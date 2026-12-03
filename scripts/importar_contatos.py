#!/usr/bin/env python3
"""Importa a agenda do celular do Carlos: casa os contatos com clientes e pets e preenche o WhatsApp.

Uso:
    python3 scripts/importar_contatos.py dados/contatos.vcf dados/clientes.csv --saida dados/saida
    python3 scripts/importar_contatos.py dados/contatos.csv dados/clientes.csv --empresa <uuid>

Entradas:
    1) contatos exportados do celular: .vcf (celular ou Google Contatos) ou .csv do Google Contatos
       (colunas em inglês "Name", "Phone 1 - Value", "Phone 1 - Type"... ou em português
       "Nome", "Telefone 1 - Valor", "Telefone 1 - Tipo"...);
    2) clientes.csv, exportado do banco pela Thábata. No SQL Editor do Supabase, rodar a consulta
       abaixo e usar "Download CSV" (colunas: cliente_id, cliente_nome, condominio_nome, torre, apto,
       pets, tem_contato, contato_whatsapp):

        select c.id as cliente_id, c.nome as cliente_nome, co.nome as condominio_nome, c.torre, c.apto,
               coalesce((select string_agg(p.nome, '|' order by p.nome)
                           from public.pet p where p.cliente_id = c.id and p.ativo), '') as pets,
               exists (select 1 from public.contato t where t.cliente_id = c.id) as tem_contato,
               coalesce((select string_agg(t.whatsapp, '|' order by t.created_at)
                           from public.contato t where t.cliente_id = c.id), '') as contato_whatsapp
          from public.cliente c
          left join public.condominio co on co.id = c.condominio_id
         where c.ativo
         order by c.nome;

Gera (sem tocar no banco):
    <saida>/importacao_contatos.sql   — transação para rodar no SQL Editor do Supabase
    <saida>/conferencia_contatos.csv  — o que o Carlos/Thábata precisam olhar

Como o casamento funciona (simples e conservador):
    - Nomes são normalizados: sem acento, minúsculas, sem pontuação; palavras de enfeite
      (dona, sr, res, residencial, cond, torre, apto, de, da...) são ignoradas.
    - Para cada cliente se contam: palavras do NOME do cliente que aparecem no contato; se o nome
      inteiro aparece ("nome bate"); se algum PET aparece inteiro; e o CONTEXTO, isto é, outras palavras
      do contato que são do condomínio, da torre, do apto (ou torre+apto grudados, como "L622").
    - O cliente é candidato se o nome inteiro bate, ou se há contexto junto de parte do nome ou de um pet
      ("Priscila Swiss L622", "Thor Priscila", "Bruno Res Atlântico 88", "Dona Cida Lulu").
    - Casado com certeza: um único candidato, ou um candidato claramente à frente dos outros
      (pontuação maior e com contexto). Empate ou casamento fraco (só o pet, só parte do nome)
      vai para a conferência, com os candidatos listados. Contato que não lembra nenhum cliente
      (família, fornecedor...) fica de fora e só entra na contagem.
    - Dois contatos casando com o mesmo cliente com números diferentes: nenhum é inserido, ambos
      vão para a conferência.
    - Cliente migrado da AGENDA tem como nome o texto da célula ("Life T4 274"): as palavras com
      número do nome dele contam como CONTEXTO (endereço), não como nome. Assim "Mariana Life 274"
      casa com "Life T4 274".
    - O contato criado leva o nome salvo no celular SEM as palavras de endereço e de pet (condomínio,
      torre, apto, palavras com número, bairros abreviados como JD/SC/NP, nomes dos pets); se o nome
      do cliente é um endereço (tem número), as palavras antes do número (o prédio) também saem. "Mariana Life T4 274" →
      "Mariana"; "Thor Priscila" → "Priscila". Se não sobrar nada, vai o nome do cliente. Os três
      papéis (paga, agenda, leva e busca) e "quem é" em branco; depois o SQL chama
      priv.garantir_principal para marcar os principais. O nome salvo no celular aparece na conferência.
    - Cliente que já tem contato nunca recebe inserção: vai para a conferência com o número do celular
      (a menos que seja o mesmo número que já está cadastrado).

Números (viram +55DDDnúmero, o formato que o banco aceita):
    aceita +55, 55, 0 antes do DDD, com ou sem o 9 (fixo-celular antigo de 8 dígitos ganha o 9);
    descarta número sem DDD, fixo, estrangeiro ou de tamanho estranho. Contato com vários números:
    usa o marcado como celular/WhatsApp, senão o primeiro válido; os outros ficam anotados na conferência.

Dados reais nunca entram no repositório: rode com arquivos da pasta dados/ (no .gitignore).
"""
from __future__ import annotations

import argparse
import csv
import io
import quopri
import re
import sys
import unicodedata
from dataclasses import dataclass, field
from pathlib import Path

EMPRESA = "00000000-0000-0000-0000-000000000001"
PALAVRAS_DE_ENFEITE = {
    "de", "da", "do", "das", "dos", "e", "dona", "dr", "dra", "sr", "sra", "seu", "res", "residencial",
    "cond", "condominio", "ed", "edificio", "apto", "ap", "apt", "torre", "bl", "bloco", "casa",
}
# Bairros e lugares abreviados que aparecem nos nomes salvos no celular (saem do nome do contato)
PALAVRAS_DE_LUGAR = {
    "jd", "jardim", "sc", "scs", "scsul", "np", "pq", "parque", "vl", "vila", "centro", "chac", "chacara",
}
TIPOS_CELULAR = ("cell", "mobile", "celular", "whatsapp", "iphone", "android", "movel")
UUID_RE = re.compile(r"^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$")


# ------------------------------------------------------------------ modelos
@dataclass
class Telefone:
    bruto: str
    tipos: set[str] = field(default_factory=set)

    @property
    def e_celular(self) -> bool:
        return any(any(t in tipo for t in TIPOS_CELULAR) for tipo in self.tipos)


@dataclass
class Contato:
    nome: str
    telefones: list[Telefone] = field(default_factory=list)


@dataclass
class Cliente:
    id: str
    nome: str
    condominio: str = ""
    torre: str = ""
    apto: str = ""
    pets: list[str] = field(default_factory=list)
    tem_contato: bool = False
    contato_whatsapp: str = ""


# ------------------------------------------------------------------ texto e telefone
def sem_acento(t: str) -> str:
    return "".join(ch for ch in unicodedata.normalize("NFD", t) if unicodedata.category(ch) != "Mn")


def palavras(t: str | None) -> list[str]:
    """Normaliza (sem acento, minúsculas, sem pontuação) e tira as palavras de enfeite."""
    if not t:
        return []
    limpo = re.sub(r"[^a-z0-9]+", " ", sem_acento(t).lower())
    return [p for p in limpo.split() if p not in PALAVRAS_DE_ENFEITE]


def limpar_telefone(bruto: str) -> tuple[str | None, str | None]:
    """Devolve (+55DDDnúmero, None) ou (None, motivo)."""
    s = (bruto or "").strip()
    if s.lower().startswith("tel:"):
        s = s[4:]
    s = s.split(";ext")[0].split(",")[0]
    internacional = s.startswith("+")
    d = re.sub(r"\D", "", s)
    if not d:
        return None, "sem dígitos"
    if internacional:
        if not d.startswith("55"):
            return None, "número estrangeiro"
        d = d[2:]
    elif d.startswith("00"):
        d = d[2:]
        if not d.startswith("55"):
            return None, "número estrangeiro"
        d = d[2:]
    elif d.startswith("55") and len(d) in (12, 13):
        d = d[2:]
    d = d.lstrip("0") if d.startswith("0") else d
    if len(d) in (8, 9):
        return None, "sem DDD"
    if len(d) not in (10, 11):
        return None, "tamanho inválido"
    ddd, resto = d[:2], d[2:]
    if ddd[0] == "0" or ddd == "00":
        return None, "DDD inválido"
    if len(resto) == 9:
        if resto[0] != "9":
            return None, "número de 9 dígitos que não começa com 9"
    else:  # 8 dígitos: fixo (2 a 5) ou celular antigo sem o 9 (6 a 9)
        if resto[0] in "2345":
            return None, "telefone fixo"
        if resto[0] in "6789":
            resto = "9" + resto
        else:
            return None, "número inválido"
    return f"+55{ddd}{resto}", None


# ------------------------------------------------------------------ leitura de contatos
def ler_texto(caminho: Path) -> str:
    dados = caminho.read_bytes()
    try:
        return dados.decode("utf-8-sig")
    except UnicodeDecodeError:
        return dados.decode("latin-1")


def _desdobrar(texto: str) -> list[str]:
    """Junta linhas dobradas (continuação com espaço/tab) e quebras suaves do quoted-printable."""
    brutas = texto.replace("\r\n", "\n").replace("\r", "\n").split("\n")
    saida: list[str] = []
    for linha in brutas:
        if linha[:1] in (" ", "\t") and saida:
            saida[-1] += linha[1:]
        else:
            saida.append(linha)
    final: list[str] = []
    i = 0
    while i < len(saida):
        linha = saida[i]
        while "QUOTED-PRINTABLE" in linha.upper().split(":", 1)[0] and linha.endswith("=") and i + 1 < len(saida):
            i += 1
            linha = linha[:-1] + saida[i]
        final.append(linha)
        i += 1
    return final


def _decodificar_qp(valor: str, charset: str) -> str:
    try:
        return quopri.decodestring(valor.encode("latin-1", "replace")).decode(charset or "utf-8", "replace")
    except Exception:  # noqa: BLE001
        return valor


def ler_vcf(texto: str) -> list[Contato]:
    contatos: list[Contato] = []
    atual: dict | None = None
    for linha in _desdobrar(texto):
        if not linha.strip():
            continue
        if linha.strip().upper() == "BEGIN:VCARD":
            atual = {"fn": "", "n": "", "tels": [], "rotulos": {}}
            continue
        if linha.strip().upper() == "END:VCARD":
            if atual is not None:
                nome = atual["fn"] or atual["n"]
                tels = []
                for grupo, tel in atual["tels"]:
                    if grupo and grupo in atual["rotulos"]:
                        tel.tipos.add(atual["rotulos"][grupo])
                    tels.append(tel)
                contatos.append(Contato(nome.strip(), tels))
            atual = None
            continue
        if atual is None or ":" not in linha:
            continue
        chave, valor = linha.split(":", 1)
        partes = chave.split(";")
        grupo = None
        nome_prop = partes[0]
        if "." in nome_prop:
            grupo, nome_prop = nome_prop.split(".", 1)
        nome_prop = nome_prop.upper()
        params = partes[1:]
        charset = "utf-8"
        qp = False
        tipos: set[str] = set()
        for p in params:
            k, _, v = p.partition("=")
            ku = k.upper()
            if ku == "ENCODING" and v.upper() == "QUOTED-PRINTABLE":
                qp = True
            elif ku == "CHARSET":
                charset = v
            elif ku == "TYPE":
                tipos.update(x.strip().lower() for x in v.split(","))
            elif not v:  # vCard 2.1: parâmetro solto (CELL, VOICE, PREF)
                if ku == "QUOTED-PRINTABLE":
                    qp = True
                else:
                    tipos.add(ku.lower())
        if qp:
            valor = _decodificar_qp(valor, charset)
        valor = valor.replace("\\,", ",").replace("\\;", ";").replace("\\n", " ").replace("\\\\", "\\")
        if nome_prop == "FN":
            atual["fn"] = valor.strip()
        elif nome_prop == "N":
            f = [x.strip() for x in valor.split(";")] + [""] * 5
            atual["n"] = " ".join(x for x in (f[3], f[1], f[2], f[0], f[4]) if x)
        elif nome_prop == "TEL":
            atual["tels"].append((grupo, Telefone(valor.strip(), tipos)))
        elif nome_prop == "X-ABLABEL" and grupo:
            atual["rotulos"][grupo] = valor.strip().lower()
    return contatos


def _norm_cab(c: str) -> str:
    return re.sub(r"\s+", " ", sem_acento(c).lower()).strip()


def _delimitador(texto: str) -> str:
    primeira = texto.split("\n", 1)[0]
    return ";" if primeira.count(";") > primeira.count(",") else ","


def ler_csv_google(texto: str) -> list[Contato]:
    leitor = csv.reader(io.StringIO(texto), delimiter=_delimitador(texto))
    linhas = list(leitor)
    if not linhas:
        return []
    cab = [_norm_cab(c) for c in linhas[0]]
    pos = {c: i for i, c in enumerate(cab)}

    def col(*nomes: str) -> int | None:
        for n in nomes:
            if n in pos:
                return pos[n]
        return None

    i_nome = col("name", "nome", "nome completo", "display name")
    i_primeiro = col("first name", "given name", "primeiro nome", "nome proprio", "nome dado")
    i_meio = col("middle name", "additional name", "nome do meio", "segundo nome")
    i_ultimo = col("last name", "family name", "sobrenome")
    fones: list[tuple[int, int | None]] = []
    for i, c in enumerate(cab):
        m = re.match(r"^(?:phone|telefone)\s*(\d+)\s*-\s*(?:value|valor)$", c)
        if m:
            n = m.group(1)
            tipo = col(f"phone {n} - type", f"phone {n} - label", f"telefone {n} - tipo", f"telefone {n} - rotulo")
            fones.append((i, tipo))
    if not fones:
        raise SystemExit("O CSV não tem colunas de telefone (\"Phone 1 - Value\" ou \"Telefone 1 - Valor\").")

    def cel(linha: list[str], i: int | None) -> str:
        return linha[i].strip() if i is not None and i < len(linha) else ""

    contatos = []
    for linha in linhas[1:]:
        if not any(x.strip() for x in linha):
            continue
        nome = cel(linha, i_nome) or " ".join(x for x in (cel(linha, i_primeiro), cel(linha, i_meio), cel(linha, i_ultimo)) if x)
        tels = []
        for i_val, i_tipo in fones:
            valores = [v.strip() for v in cel(linha, i_val).split(":::") if v.strip()]
            tipos = [t.strip().lower() for t in cel(linha, i_tipo).split(":::")] if i_tipo is not None else []
            for k, v in enumerate(valores):
                t = tipos[k] if k < len(tipos) else (tipos[0] if len(tipos) == 1 else "")
                tels.append(Telefone(v, {t} if t else set()))
        contatos.append(Contato(nome, tels))
    return contatos


def ler_contatos(caminho: Path) -> list[Contato]:
    texto = ler_texto(caminho)
    ext = caminho.suffix.lower()
    if ext == ".vcf":
        return ler_vcf(texto)
    if ext == ".csv":
        return ler_csv_google(texto)
    raise SystemExit("Arquivo de contatos precisa ser .vcf ou .csv.")


def ler_clientes(caminho: Path) -> list[Cliente]:
    texto = ler_texto(caminho)
    leitor = csv.DictReader(io.StringIO(texto), delimiter=_delimitador(texto))
    leitor.fieldnames = [_norm_cab(c) for c in (leitor.fieldnames or [])]
    obrigatorias = {"cliente_id", "cliente_nome"}
    if not obrigatorias <= set(leitor.fieldnames):
        raise SystemExit("clientes.csv precisa das colunas cliente_id e cliente_nome (veja a consulta no topo do script).")
    clientes = []
    for r in leitor:
        cid = (r.get("cliente_id") or "").strip()
        if not UUID_RE.match(cid):
            raise SystemExit(f"cliente_id inválido no clientes.csv: {cid!r}")
        pets = [p.strip() for p in (r.get("pets") or "").split("|") if p.strip()]
        clientes.append(Cliente(
            id=cid.lower(), nome=(r.get("cliente_nome") or "").strip(),
            condominio=(r.get("condominio_nome") or "").strip(), torre=(r.get("torre") or "").strip(),
            apto=(r.get("apto") or "").strip(), pets=pets,
            tem_contato=(r.get("tem_contato") or "").strip().lower() in ("t", "true", "sim", "1", "s", "yes"),
            contato_whatsapp=(r.get("contato_whatsapp") or "").strip()))
    return clientes


# ------------------------------------------------------------------ casamento
@dataclass
class Pontuacao:
    cliente: Cliente
    nome_ok: bool
    pet_ok: bool
    nome_hits: int
    contexto: int

    @property
    def candidato(self) -> bool:
        return self.nome_ok or (self.contexto >= 1 and (self.nome_hits >= 1 or self.pet_ok))

    @property
    def forca(self) -> int:
        return 2 * self.nome_ok + 2 * self.pet_ok + self.nome_hits + self.contexto

    @property
    def fraco(self) -> bool:
        return self.pet_ok or self.nome_hits >= 1


def _tem_numero(w: str) -> bool:
    return bool(re.search(r"\d", w))


def _palavras_contexto(c: Cliente) -> set[str]:
    p = set(palavras(c.condominio)) | set(palavras(c.torre)) | set(palavras(c.apto))
    t, a = "".join(palavras(c.torre)), "".join(palavras(c.apto))
    if t and a:
        p.add(t + a)
    # cliente migrado da AGENDA: o nome é o texto da célula ("Life T4 274"); o que tem número é endereço
    p |= {w for w in palavras(c.nome) if _tem_numero(w)}
    return {x for x in p if len(x) >= 2 or x.isdigit()}


def nome_do_contato(nome_no_celular: str, c: Cliente) -> str:
    """Nome da pessoa: o salvo no celular sem endereço, lugar e pets. Sem sobra, o nome do cliente."""
    tirar = _palavras_contexto(c) | PALAVRAS_DE_LUGAR
    for pet in c.pets:
        tirar |= set(palavras(pet))
    restos = []
    for tok in nome_no_celular.split():
        ws = palavras(tok)
        if not ws or any(_tem_numero(w) for w in ws) or set(ws) & tirar:
            continue
        restos.append(tok.strip(".,;:-/"))
    restos = [t for t in restos if t]
    nome_cliente = palavras(c.nome)
    if any(_tem_numero(w) for w in nome_cliente):
        # nome do cliente é endereço ("Life T4 274", "Domo Prime T10 282 Renata"): as palavras antes do
        # primeiro número são o prédio e saem; o que vem depois do número pode ser a pessoa e fica
        primeiro = next(i for i, w in enumerate(nome_cliente) if _tem_numero(w))
        predio = set(nome_cliente[:primeiro])
        restos = [t for t in restos if not set(palavras(t)) <= predio]
    if not restos:
        return c.nome
    nome = " ".join(restos)
    return nome.title() if nome.isupper() else nome


def pontuar(contato_nome: str, c: Cliente) -> Pontuacao:
    T = set(palavras(contato_nome))
    # separa "l622" em "l" + "622" também, para casar com torre/apto cadastrados à parte
    extra = set()
    for w in T:
        for pedaco in re.findall(r"[a-z]+|\d+", w):
            if pedaco != w and (len(pedaco) >= 2 or pedaco.isdigit()):
                extra.add(pedaco)
    T |= extra
    nome_p = [x for x in palavras(c.nome)]
    # palavras com número no nome (cliente migrado) contam como contexto, não como nome
    hits = {x for x in nome_p if x in T and len(x) >= 2 and not _tem_numero(x)}
    nome_ok = bool(nome_p) and all(x in T for x in nome_p)
    usados = set(hits)
    pet_ok = False
    for pet in c.pets:
        pp = palavras(pet)
        if pp and all(x in T for x in pp):
            pet_ok = True
            usados |= set(pp)
    contexto = len((T - usados) & _palavras_contexto(c))
    return Pontuacao(c, nome_ok, pet_ok, len(hits), contexto)


@dataclass
class Resultado:
    contato: Contato
    status: str  # "casado" | "duvidoso" | "sem"
    cliente: Cliente | None = None
    candidatos: list[Pontuacao] = field(default_factory=list)
    motivo: str = ""


def casar(contato: Contato, clientes: list[Cliente]) -> Resultado:
    pts = [pontuar(contato.nome, c) for c in clientes]
    fortes = [p for p in pts if p.candidato]
    if fortes:
        topo = max(p.forca for p in fortes)
        lideres = [p for p in fortes if p.forca == topo]
        if len(fortes) == 1:
            return Resultado(contato, "casado", fortes[0].cliente)
        if len(lideres) == 1 and lideres[0].contexto >= 1:
            return Resultado(contato, "casado", lideres[0].cliente)
        return Resultado(contato, "duvidoso", candidatos=sorted(lideres if len(lideres) > 1 else fortes,
                                                                key=lambda p: -p.forca)[:5],
                         motivo="mais de um cliente possível" if len(lideres) > 1 else "casamento sem contexto suficiente")
    fracos = sorted((p for p in pts if p.fraco), key=lambda p: -p.forca)
    if fracos:
        return Resultado(contato, "duvidoso", candidatos=fracos[:5], motivo="casamento fraco (só parte do nome ou só o pet)")
    return Resultado(contato, "sem")


def escolher_numero(contato: Contato) -> tuple[str | None, list[str], list[str]]:
    """Devolve (número escolhido, outros números válidos, motivos dos descartados)."""
    validos: list[tuple[str, Telefone]] = []
    descartes: list[str] = []
    vistos: set[str] = set()
    for t in contato.telefones:
        n, motivo = limpar_telefone(t.bruto)
        if n is None:
            descartes.append(f"{t.bruto} ({motivo})")
        elif n not in vistos:
            vistos.add(n)
            validos.append((n, t))
    if not validos:
        return None, [], descartes
    escolhido = next((n for n, t in validos if t.e_celular), validos[0][0])
    return escolhido, [n for n, _ in validos if n != escolhido], descartes


def descrever(c: Cliente) -> str:
    local = " ".join(x for x in (c.condominio, f"T{c.torre}" if c.torre else "", f"ap {c.apto}" if c.apto else "") if x)
    extras = "; ".join(x for x in (local, "pets: " + ", ".join(c.pets) if c.pets else "") if x)
    return f"{c.nome} ({extras})" if extras else c.nome


# ------------------------------------------------------------------ processamento e SQL
def processar(contatos: list[Contato], clientes: list[Cliente]) -> tuple[list[tuple[Cliente, str, str]], list[dict], dict]:
    """Devolve (inserções [(cliente, número, nome do contato)], conferência, estatísticas)."""
    conferir: list[dict] = []
    stats = {"contatos": len(contatos), "sem_telefone_ou_cliente": 0, "casados": 0, "duvidosos": 0, "inseridos": 0}

    def linha(contato: Contato, motivo: str, candidatos: str = "", numero: str = "", outros: str = "") -> dict:
        return {"contato_no_celular": contato.nome, "telefone": numero or "; ".join(t.bruto for t in contato.telefones),
                "motivo": motivo, "clientes_possiveis": candidatos, "outros_numeros": outros}

    por_cliente: dict[str, list[tuple[Resultado, str | None, list[str], list[str]]]] = {}
    for contato in contatos:
        r = casar(contato, clientes)
        if r.status == "sem":
            stats["sem_telefone_ou_cliente"] += 1
            continue
        numero, outros, descartes = escolher_numero(contato)
        if r.status == "duvidoso":
            stats["duvidosos"] += 1
            conferir.append(linha(contato, r.motivo + ("" if numero else "; sem número válido"),
                                  " / ".join(descrever(p.cliente) for p in r.candidatos), numero or "",
                                  "; ".join(outros + descartes)))
            continue
        stats["casados"] += 1
        por_cliente.setdefault(r.cliente.id, []).append((r, numero, outros, descartes))

    inserir: list[tuple[Cliente, str, str]] = []
    for cid, itens in por_cliente.items():
        cliente = itens[0][0].cliente
        desc = descrever(cliente)
        numeros = {n for _, n, _, _ in itens if n}
        if len(itens) > 1 and len(numeros) > 1:
            for r, n, outros, descartes in itens:
                conferir.append(linha(r.contato, "mais de um contato do celular casou com este cliente; escolher o número certo",
                                      desc, n or "", "; ".join(outros + descartes)))
            continue
        r, numero, outros, descartes = itens[0]
        if numero is None:
            conferir.append(linha(r.contato, "casou com o cliente, mas não há número de WhatsApp válido", desc, "",
                                  "; ".join(descartes)))
            continue
        if cliente.tem_contato:
            atuais = [x for x in cliente.contato_whatsapp.split("|") if x]
            if numero in atuais:
                continue
            conferir.append(linha(r.contato, f"já tem contato; conferir número {numero}"
                                  + (f" (cadastrado: {', '.join(atuais)})" if atuais else ""), desc, numero,
                                  "; ".join(outros + descartes)))
            continue
        inserir.append((cliente, numero, nome_do_contato(r.contato.nome, cliente)))
        stats["inseridos"] += 1
        if outros or descartes:
            conferir.append(linha(r.contato, f"inserido {numero}; o contato tem outros números", desc, numero,
                                  "; ".join(outros + descartes)))
    return inserir, conferir, stats


def sql_texto(t: str | None) -> str:
    return "null" if t is None else "'" + t.replace("\x00", "").replace("'", "''") + "'"


def gerar_sql(inserir: list[tuple], empresa: str = EMPRESA) -> str:
    """inserir: [(cliente, número, nome do contato)]; sem o nome, vai o do cliente."""
    if not UUID_RE.match(empresa):
        raise SystemExit("--empresa precisa ser um uuid.")
    linhas = [
        "-- Importação de contatos gerada por scripts/importar_contatos.py",
        f"-- {len(inserir)} contatos novos (WhatsApp) para clientes que ainda não tinham contato.",
        "-- Rodar uma vez só, no SQL Editor do Supabase. Repetir é seguro: quem já tem contato não recebe outro.",
        "begin;",
        "",
    ]
    for cliente, numero, *resto in inserir:
        nome = resto[0] if resto and resto[0] else cliente.nome
        linhas.append(
            "insert into public.contato (empresa_id, cliente_id, nome, whatsapp, quem_e, paga, agenda, leva_busca) "
            f"select {sql_texto(empresa)}, {sql_texto(cliente.id)}::uuid, {sql_texto(nome)}, {sql_texto(numero)}, "
            "null, true, true, true "
            f"where not exists (select 1 from public.contato where cliente_id = {sql_texto(cliente.id)}::uuid);")
    if inserir:
        ids = ", ".join(sql_texto(item[0].id) + "::uuid" for item in inserir)
        linhas += ["", f"select priv.garantir_principal(id) from public.cliente where id in ({ids});"]
    linhas += ["", "commit;", ""]
    return "\n".join(linhas)


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("contatos", type=Path, help=".vcf ou .csv do Google Contatos")
    ap.add_argument("clientes", type=Path, help="CSV de clientes e pets exportado do banco")
    ap.add_argument("--saida", type=Path, default=Path("dados/saida"))
    ap.add_argument("--empresa", default=EMPRESA)
    a = ap.parse_args(argv)

    contatos = ler_contatos(a.contatos)
    clientes = ler_clientes(a.clientes)
    inserir, conferir, stats = processar(contatos, clientes)
    sql = gerar_sql(inserir, a.empresa)

    a.saida.mkdir(parents=True, exist_ok=True)
    (a.saida / "importacao_contatos.sql").write_text(sql, encoding="utf-8")
    with open(a.saida / "conferencia_contatos.csv", "w", newline="", encoding="utf-8-sig") as f:
        w = csv.DictWriter(f, fieldnames=["contato_no_celular", "telefone", "motivo", "clientes_possiveis", "outros_numeros"],
                           delimiter=";")
        w.writeheader()
        w.writerows(conferir)
    print(f"{stats['contatos']} contatos lidos, {stats['inseridos']} para inserir, {len(conferir)} para conferir, "
          f"{stats['sem_telefone_ou_cliente']} sem relação com clientes. Arquivos em {a.saida}/")
    return 0


if __name__ == "__main__":
    sys.exit(main())
