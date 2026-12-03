#!/usr/bin/env python3
"""Migra a AGENDA.xlsx para o banco: clientes, pets e recorrências (posições-padrão).

Em duas passadas, porque o texto da célula muda entre as semanas (horário, número de pets,
abreviações) e o script não tem como saber sozinho que "LIFE T4 274 13:30 / 15:30" e
"LIFE T4 274 14:30 / 15:30" são o mesmo cliente:

1. python3 scripts/migrar_agenda.py dados/AGENDA.xlsx
   Gera dados/saida/mapa_agenda.csv (um texto por linha → cliente, nº de pets, restrição de
   horário, "mesmo cliente que…") e dados/saida/conferencia_agenda.csv. Não gera SQL.
   A Thábata e o Carlos editam o mapa: textos com o MESMO valor na coluna "cliente" viram um
   cliente só; "cliente" em branco tira o texto da migração.
2. python3 scripts/migrar_agenda.py dados/AGENDA.xlsx --mapa dados/saida/mapa_agenda.csv --inicio 2026-12-07
   Gera dados/saida/migracao_agenda.sql (para o SQL Editor do Supabase) e a conferência final.

Como a planilha é lida (abas "A", "B", "C" e "D" = semanas do ciclo):
    - 6 blocos de dias, segunda a sábado, cada um com 3 colunas (VAN 01, VAN 02, VAN 03);
    - da linha 5 em diante, um cliente por célula, na ordem do dia (posição);
    - verde = semanal, azul = quinzenal; outras cores (mensais, avulsos) ficam de fora;
    - "(n)" = quantidade de pets; número solto de 1 algarismo no meio ou no fim (ex.: "ANA TABOÃO 2")
      também é tomado como nº de pets (sugestão; confira no mapa);
    - horários ("A PARTIR DAS 10H", "ATÉ 11 PRONTO", "14H", "13:30 / 15:30") saem do nome para a
      restrição de horário do cliente;
    - "SC" = São Caetano do Sul; "NP" = Nova Petrópolis (bairro).
O mesmo cliente na mesma van e dia é a mesma posição. Verde que aparece só em A+C ou só em B+D
(cliente semanal que alterna de van) vira posição quinzenal daquela van (D-020).

Dados reais nunca entram no repositório: rode com arquivos da pasta dados/ (no .gitignore).
"""
from __future__ import annotations

import argparse
import csv
import datetime as dt
import re
import sys
import unicodedata
import uuid
from collections import defaultdict
from dataclasses import dataclass, field
from pathlib import Path

ABAS = ("A", "B", "C", "D")
PRIMEIRA_LINHA = 5
# coluna inicial de cada dia (1 = A): segunda A, terça E, quarta I, quinta M, sexta Q, sábado U
DIAS = {1: 1, 2: 5, 3: 9, 4: 13, 5: 17, 6: 21}
VERDE = "00FF00"
AZUL = "00FFFF"
EMPRESA = "00000000-0000-0000-0000-000000000001"
NAMESPACE = uuid.UUID("6f1d3a52-7c2e-4f7e-9b1a-1d2c3b4a5e6f")  # ids estáveis a cada execução
NOMES_DIAS = {1: "segunda", 2: "terça", 3: "quarta", 4: "quinta", 5: "sexta", 6: "sábado"}
CURTO_DIAS = {1: "seg", 2: "ter", 3: "qua", 4: "qui", 5: "sex", 6: "sáb"}
COLUNAS_MAPA = ["texto", "cliente", "pets", "restricao_horario", "mesmo_cliente_que", "onde", "observacao"]


@dataclass
class Celula:
    semana: str
    dia: int
    van: int  # 1..3
    posicao: int
    texto: str
    cor: str


@dataclass
class Sugestao:
    nome: str
    pets: int
    restricao: str | None
    notas: list[str] = field(default_factory=list)


@dataclass
class Entrada:
    """Uma linha do mapa: o que um texto da planilha significa."""
    texto: str
    cliente: str  # vazio = fica de fora
    pets: int
    restricao: str | None


@dataclass
class Posicao:
    chave: str
    nome: str
    pets: int
    dia: int
    van: int
    cor: str
    semanas: set[str] = field(default_factory=set)
    posicoes: list[int] = field(default_factory=list)
    bairro: str | None = None
    cidade: str | None = None
    restricao: str | None = None
    textos: set[str] = field(default_factory=set)
    # (semana, texto) de cada célula, para achar o cliente repetido no mesmo dia
    celulas: list[tuple[str, str]] = field(default_factory=list)


# ---------------------------------------------------------------- leitura da planilha

def cor_da_celula(c) -> str:
    if c.fill is None or c.fill.fill_type is None:
        return ""
    rgb = str(c.fill.fgColor.rgb or "")
    return rgb[-6:].upper()


def ler_planilha(caminho: Path) -> list[Celula]:
    import openpyxl

    wb = openpyxl.load_workbook(caminho, data_only=True)
    faltam = [a for a in ABAS if a not in wb.sheetnames]
    if faltam:
        raise SystemExit(f"A planilha não tem as abas {', '.join(faltam)}.")
    celulas: list[Celula] = []
    for semana in ABAS:
        ws = wb[semana]
        for dia, col in DIAS.items():
            for van in (1, 2, 3):
                coluna = col + van - 1
                for linha in range(PRIMEIRA_LINHA, ws.max_row + 1):
                    c = ws.cell(linha, coluna)
                    if c.value is None or not str(c.value).strip():
                        continue
                    celulas.append(Celula(semana, dia, van, linha - PRIMEIRA_LINHA + 1, str(c.value), cor_da_celula(c)))
    return celulas


# ---------------------------------------------------------------- interpretação do texto

def sem_acento(t: str) -> str:
    return "".join(ch for ch in unicodedata.normalize("NFD", t) if unicodedata.category(ch) != "Mn")


def espacos(t: str) -> str:
    return re.sub(r"\s+", " ", t).strip()


def chave_texto(t: str) -> str:
    """Mesmo texto, sem diferença de espaços, maiúsculas e acentos."""
    return sem_acento(espacos(t)).upper()


_HORA = r"\d{1,2}(?::\d{2})?(?:\s?h(?:\d{2})?\b)?"
_HORA_FORTE = r"\d{1,2}(?::\d{2}(?:\s?h\b)?|\s?h(?:\d{2})?\b)"  # com ":" ou "h": não é número de apto
_ANTES = r"(?<![\w:/])"
PADROES_HORARIO = [
    (rf"\bentre\s+{_HORA}\s*(?:-|\ba\b|\be\b)\s*{_HORA}", ""),
    (rf"\ba\s+partir(?:\s+d[ae]s?)?\s+{_HORA}", ""),
    (rf"\bap[oó]s(?:\s+[aà]s)?\s+{_HORA}", ""),
    (rf"\bat[eé](?:\s+[aà]s)?\s+{_HORA}(?:\s+(?:pronto|p)\b)?", ""),
    (rf"{_ANTES}{_HORA}\s*(?:/|\be\b)\s*{_HORA_FORTE}", ""),
    (rf"{_ANTES}{_HORA_FORTE}(?![\w:/])", "às "),
]


def _texto_horario(trecho: str, prefixo: str) -> str:
    t = espacos(trecho).lower()
    t = re.sub(r"\bate\b", "até", t)
    t = re.sub(r"\bapos\b", "após", t)
    t = re.sub(r"\bp$", "pronto", t)
    t = re.sub(r"(\d)\s+h\b", r"\1h", t)
    t = re.sub(r"(\d:\d\d)\s?h\b", r"\1", t)
    t = re.sub(r"^a partir (\d)", r"a partir das \1", t)
    return prefixo + t


def tirar_horarios(texto: str) -> tuple[str, list[str]]:
    restos, achados = texto, []
    for padrao, prefixo in PADROES_HORARIO:
        while True:
            m = re.search(padrao, restos, re.IGNORECASE)
            if not m:
                break
            achados.append((m.start(), _texto_horario(m.group(0), prefixo)))
            restos = restos[: m.start()] + " " + restos[m.end():]
    return espacos(restos), [t for _, t in sorted(achados)]


def sugerir(texto: str) -> Sugestao:
    """Sugestão para o mapa: nome sem horário e sem nº de pets; nº de pets; restrição de horário."""
    nome = espacos(texto)
    notas: list[str] = []
    pets = None
    m = re.search(r"\((\d{1,2})\)", nome)
    if m:
        pets = max(1, int(m.group(1)))
        nome = espacos(nome[: m.start()] + " " + nome[m.end():])
    nome, horarios = tirar_horarios(nome)
    if pets is None:
        tokens = nome.split(" ")
        for i in range(len(tokens) - 1, 0, -1):
            anterior = tokens[i - 1]
            if re.fullmatch(r"[1-9]", tokens[i]) and not re.fullmatch(r"[A-Za-z]", anterior):
                pets = int(tokens[i])
                notas.append(f"nº de pets pelo número solto \"{tokens[i]}\"")
                nome = " ".join(tokens[:i] + tokens[i + 1:])
                break
    nome = espacos(nome).strip(" -/")
    if not nome:
        nome = espacos(texto)
    return Sugestao(nome.title(), pets or 1, "; ".join(horarios) or None, notas)


def localidade(texto: str) -> tuple[str | None, str | None]:
    palavras = re.split(r"[\s.]+", sem_acento(texto).upper())
    bairro = "Nova Petrópolis" if "NP" in palavras or "NOVA PETROPOLIS" in " ".join(palavras) else None
    cidade = "São Caetano do Sul" if {"SC", "SCSUL", "SCS"} & set(palavras) else None
    return bairro, cidade


def interpretar(texto: str) -> tuple[str, str, int, str | None, str | None]:
    """Devolve (chave, nome sugerido, pets, bairro, cidade). Chave = cliente sugerido normalizado."""
    s = sugerir(texto)
    bairro, cidade = localidade(texto)
    return chave_texto(s.nome), s.nome, s.pets, bairro, cidade


# ---------------------------------------------------------------- textos parecidos

def _tokens(nome: str) -> tuple[set[str], set[str]]:
    t = chave_texto(nome)
    t = t.replace("NOVA PETROPOLIS", "NP").replace("SAO CAETANO", "SC")
    t = re.sub(r"\b(SCSUL|SCS)\b", "SC", t)
    toks = [x for x in re.split(r"[\s.\-/]+", t) if x]
    numeros = {x for x in toks if re.search(r"\d", x)}
    palavras = {x for x in toks if not re.search(r"\d", x) and len(x) > 1}
    return numeros, palavras


def _palavra_casa(a: str, b: str) -> bool:
    return a == b or (min(len(a), len(b)) >= 3 and (a.startswith(b) or b.startswith(a)))


def parecidos(a: str, b: str) -> bool:
    """Dois nomes sugeridos que podem ser o mesmo cliente (o mapa decide)."""
    na, pa = _tokens(a)
    nb, pb = _tokens(b)
    menor_n, maior_n = (na, nb) if len(na) <= len(nb) else (nb, na)
    if na and nb and not menor_n <= maior_n:
        return False  # apartamentos diferentes
    if menor_n and menor_n <= maior_n and any(re.search(r"\d\d", x) for x in menor_n):
        return True  # mesmo endereço (torre/apto/casa), ex.: "Ceramica N 23" e "N 23 Casa 242"
    if not pa or not pb:
        return False
    menor, maior = (pa, pb) if len(pa) <= len(pb) else (pb, pa)
    return all(any(_palavra_casa(x, y) for y in maior) for x in menor)


# ---------------------------------------------------------------- mapa

def montar_mapa(celulas: list[Celula]) -> list[dict]:
    """Uma linha por texto verde/azul (sem diferença de espaços, maiúsculas e acentos)."""
    linhas: dict[str, dict] = {}
    onde: dict[str, set[tuple]] = defaultdict(set)
    for c in celulas:
        if c.cor not in (VERDE, AZUL):
            continue
        k = chave_texto(c.texto)
        if k not in linhas:
            s = sugerir(c.texto)
            linhas[k] = {"texto": espacos(c.texto), "cliente": s.nome, "pets": s.pets,
                         "restricao_horario": s.restricao or "", "mesmo_cliente_que": "", "onde": "",
                         "observacao": "; ".join(s.notas)}
        onde[k].add((c.dia, c.van, c.semana))

    for k, linha in linhas.items():
        por_lugar: dict[tuple, str] = defaultdict(str)
        for dia, van, semana in sorted(onde[k]):
            por_lugar[(dia, van)] += semana
        linha["onde"] = ", ".join(f"{CURTO_DIAS[d]} Van {v} {s}" for (d, v), s in sorted(por_lugar.items()))

    # mesmo cliente sugerido (juntados) e parecidos (para decidir)
    por_cliente: dict[str, list[str]] = defaultdict(list)
    for k, linha in linhas.items():
        por_cliente[chave_texto(linha["cliente"])].append(k)
    clientes = sorted(por_cliente)
    for k, linha in linhas.items():
        ck = chave_texto(linha["cliente"])
        juntos = [linhas[o]["texto"] for o in por_cliente[ck] if o != k]
        if juntos:
            linha["observacao"] = "; ".join(filter(None, [linha["observacao"], "juntado com: " + " | ".join(juntos)]))
        semelhantes = [linhas[por_cliente[o][0]]["cliente"] for o in clientes
                       if o != ck and parecidos(linha["cliente"], linhas[por_cliente[o][0]]["cliente"])]
        linha["mesmo_cliente_que"] = " | ".join(semelhantes)
    return sorted(linhas.values(), key=lambda x: (chave_texto(x["cliente"]), chave_texto(x["texto"])))


def escrever_mapa(caminho: Path, linhas: list[dict]) -> None:
    with open(caminho, "w", newline="", encoding="utf-8-sig") as f:
        w = csv.DictWriter(f, fieldnames=COLUNAS_MAPA, delimiter=";")
        w.writeheader()
        w.writerows(linhas)


def ler_mapa(caminho: Path) -> dict[str, Entrada]:
    """Lê o mapa editado (aceita ';' ou ',' e o arquivo salvo de novo pelo Excel)."""
    bruto = caminho.read_bytes()
    try:
        conteudo = bruto.decode("utf-8-sig")
    except UnicodeDecodeError:
        conteudo = bruto.decode("cp1252")
    primeira = conteudo.splitlines()[0] if conteudo else ""
    sep = ";" if primeira.count(";") >= primeira.count(",") else ","
    leitor = csv.DictReader(conteudo.splitlines(), delimiter=sep)
    faltam = [c for c in ("texto", "cliente", "pets", "restricao_horario") if c not in (leitor.fieldnames or [])]
    if faltam:
        raise SystemExit(f"O mapa {caminho} não tem as colunas {', '.join(faltam)}.")
    mapa: dict[str, Entrada] = {}
    for n, linha in enumerate(leitor, start=2):
        texto = espacos(linha.get("texto") or "")
        if not texto:
            continue
        pets_txt = (linha.get("pets") or "").strip()
        try:
            pets = int(pets_txt) if pets_txt else 1
        except ValueError:
            raise SystemExit(f"Mapa, linha {n}: \"pets\" tem que ser um número (está \"{pets_txt}\").")
        if not 1 <= pets <= 20:
            raise SystemExit(f"Mapa, linha {n}: \"pets\" tem que ser de 1 a 20 (está {pets}).")
        mapa[chave_texto(texto)] = Entrada(texto, espacos(linha.get("cliente") or ""), pets,
                                           espacos(linha.get("restricao_horario") or "") or None)
    return mapa


def mapa_sugerido(celulas: list[Celula]) -> dict[str, Entrada]:
    return {chave_texto(l["texto"]): Entrada(l["texto"], l["cliente"], int(l["pets"]), l["restricao_horario"] or None)
            for l in montar_mapa(celulas)}


# ---------------------------------------------------------------- agrupamento

def juntar_restricoes(a: str | None, b: str | None) -> str | None:
    itens: list[str] = []
    for t in (a, b):
        for x in (t or "").split("; "):
            if x and x not in itens:
                itens.append(x)
    return "; ".join(itens) or None


def agrupar(celulas: list[Celula], mapa: dict[str, Entrada] | None = None) -> tuple[list[Posicao], list[dict]]:
    """Junta as células do mesmo cliente (pelo mapa) na mesma van e dia. Devolve posições e ignorados.
    Sem mapa, usa o mapa sugerido (como se ninguém tivesse editado)."""
    if mapa is None:
        mapa = mapa_sugerido(celulas)
    grupos: dict[tuple, Posicao] = {}
    ignorados: list[dict] = []

    def ignorar(c: Celula, motivo: str):
        ignorados.append({"motivo": motivo, "texto": espacos(c.texto), "semana": c.semana, "dia": c.dia,
                          "van": c.van, "posicao": c.posicao})

    for c in celulas:
        if c.cor not in (VERDE, AZUL):
            ignorar(c, "cor não é verde nem azul (mensal/avulso: entra à mão)")
            continue
        e = mapa.get(chave_texto(c.texto))
        if e is None:
            s = sugerir(c.texto)
            e = Entrada(espacos(c.texto), s.nome, s.pets, s.restricao)
            ignorar(c, f"texto não está no mapa: entrou como \"{s.nome}\" (gere o mapa de novo ou acrescente a linha)")
        if not e.cliente:
            ignorar(c, "cliente em branco no mapa: fica de fora")
            continue
        chave = chave_texto(e.cliente)
        bairro, cidade = localidade(c.texto)
        k = (chave, c.dia, c.van)
        p = grupos.get(k)
        if p is None:
            p = grupos[k] = Posicao(chave, e.cliente, e.pets, c.dia, c.van, c.cor)
        p.semanas.add(c.semana)
        p.posicoes.append(c.posicao)
        p.pets = max(p.pets, e.pets)
        p.textos.add(espacos(c.texto))
        p.celulas.append((c.semana, espacos(c.texto)))
        p.bairro = p.bairro or bairro
        p.cidade = p.cidade or cidade
        p.restricao = juntar_restricoes(p.restricao, e.restricao)
        if p.cor != c.cor:
            p.cor = VERDE if VERDE in (p.cor, c.cor) else p.cor
    return list(grupos.values()), ignorados


def classificar(p: Posicao) -> tuple[str, str | None, str | None]:
    """Devolve (frequencia, quinzena, problema para conferir)."""
    s = p.semanas
    if p.cor == VERDE:
        if s == set(ABAS):
            return "semanal", None, None
        # Verde que alterna de van (ex.: Van 1 em A+C e Van 3 em B+D) vira duas posições
        # quinzenais do mesmo cliente, uma em cada van. PROVISÓRIA (D-020): confirmar com o Carlos.
        if s == {"A", "C"}:
            return "quinzenal", "AC", None
        if s == {"B", "D"}:
            return "quinzenal", "BD", None
        return "semanal", None, f"verde (semanal) mas aparece só nas semanas {''.join(sorted(s))}"
    if s == {"A", "C"}:
        return "quinzenal", "AC", None
    if s == {"B", "D"}:
        return "quinzenal", "BD", None
    if s >= {"A", "C"} or s >= {"B", "D"}:
        q = "AC" if s >= {"A", "C"} else "BD"
        return "quinzenal", q, f"azul (quinzenal) mas aparece nas semanas {''.join(sorted(s))}; considerado {q[0]}+{q[1]}"
    q = "AC" if s & {"A", "C"} else "BD"
    return "quinzenal", q, f"azul (quinzenal) mas aparece só na semana {''.join(sorted(s))}; considerado {q[0]}+{q[1]}"


def semanas_da_posicao(p: Posicao) -> str:
    freq, quinzena, _ = classificar(p)
    return "ABCD" if freq == "semanal" else quinzena


def repetidos_no_dia(posicoes: list[Posicao]) -> list[dict]:
    """Cliente que, depois de juntar os textos, cai duas vezes no mesmo dia de alguma semana."""
    problemas = []
    for p in posicoes:  # dois textos juntados na mesma célula de semana (mesma van e dia)
        por_semana: dict[str, list[str]] = defaultdict(list)
        for semana, texto in p.celulas:
            por_semana[semana].append(texto)
        for semana, textos in sorted(por_semana.items()):
            if len(textos) > 1:
                problemas.append({"cliente": p.nome, "dia": NOMES_DIAS[p.dia], "van": f"Van {p.van}", "semanas": semana,
                                  "problema": "aparece mais de uma vez no mesmo dia e van (vira um atendimento só): "
                                              + " | ".join(sorted(textos))})
    por_dia: dict[tuple, list[Posicao]] = defaultdict(list)
    for p in posicoes:
        por_dia[(p.chave, p.dia)].append(p)
    for (_, dia), ps in sorted(por_dia.items()):
        if len(ps) < 2:
            continue
        for semana in ABAS:
            vans = [p for p in ps if semana in semanas_da_posicao(p)]
            if len(vans) > 1:
                problemas.append({"cliente": ps[0].nome, "dia": NOMES_DIAS[dia],
                                  "van": " e ".join(f"Van {p.van}" for p in sorted(vans, key=lambda x: x.van)),
                                  "semanas": semana,
                                  "problema": "cliente em duas vans no mesmo dia: confira o mapa (textos diferentes juntados?)"})
    return problemas


# ---------------------------------------------------------------- SQL

def sql_texto(t: str | None) -> str:
    return "null" if t is None else "'" + t.replace("'", "''") + "'"


def gerar(posicoes: list[Posicao], inicio: dt.date, empresa: str = EMPRESA) -> tuple[str, list[dict]]:
    """SQL da migração e lista de conferência."""
    conferir: list[dict] = []
    clientes: dict[str, dict] = {}  # um cliente por chave do mapa, mesmo que apareça em vários dias
    for p in sorted(posicoes, key=lambda x: (x.chave, x.dia, x.van)):
        c = clientes.setdefault(p.chave, {"id": str(uuid.uuid5(NAMESPACE, p.chave)), "nome": p.nome, "pets": p.pets,
                                          "bairro": p.bairro, "cidade": p.cidade, "restricao": p.restricao})
        c["pets"] = max(c["pets"], p.pets)
        c["bairro"] = c["bairro"] or p.bairro
        c["cidade"] = c["cidade"] or p.cidade
        c["restricao"] = juntar_restricoes(c["restricao"], p.restricao)

    linhas = [
        "-- Migração da AGENDA.xlsx gerada por scripts/migrar_agenda.py (com o mapa editado)",
        f"-- {len(clientes)} clientes, {len(posicoes)} posições-padrão, a partir de {inicio.isoformat()}",
        "-- Rodar uma vez só, no SQL Editor do Supabase. Clientes ficam marcados para completar endereço;",
        "-- pets entram como \"Pet 1\", \"Pet 2\"… (Cão, porte M, Banho) para o Carlos acertar na ficha.",
        "begin;",
        "",
    ]
    for chave, c in sorted(clientes.items()):
        linhas.append(
            "insert into public.cliente (id, empresa_id, nome, bairro, cidade, completar_endereco, restricao_horario) values "
            f"({sql_texto(c['id'])}, {sql_texto(empresa)}, {sql_texto(c['nome'])}, {sql_texto(c['bairro'])}, "
            f"{sql_texto(c['cidade'])}, true, {sql_texto(c['restricao'])});"
        )
        for n in range(1, c["pets"] + 1):
            pet_id = str(uuid.uuid5(NAMESPACE, f"{chave}|pet|{n}"))
            linhas.append(
                "insert into public.pet (id, empresa_id, cliente_id, nome, especie_id, porte, observacoes) "
                f"select {sql_texto(pet_id)}, {sql_texto(empresa)}, {sql_texto(c['id'])}, {sql_texto(f'Pet {n}')}, e.id, 'M', "
                "'Criado na migração da AGENDA: conferir nome, espécie, raça e porte.' "
                f"from public.especie e where e.empresa_id = {sql_texto(empresa)} and e.nome = 'Cão';"
            )

    for p in sorted(posicoes, key=lambda x: (x.dia, x.van, min(x.posicoes))):
        freq, quinzena, problema = classificar(p)
        posicao = min(p.posicoes)
        if len(set(p.posicoes)) > 1:
            problema = "; ".join(filter(None, [problema, f"posição varia entre as semanas ({sorted(set(p.posicoes))}); usada a {posicao}ª"]))
        c = clientes[p.chave]
        rec_id = str(uuid.uuid5(NAMESPACE, f"{p.chave}|{p.dia}|{p.van}"))
        linhas.append(
            "insert into public.recorrencia (id, empresa_id, cliente_id, frequencia, quinzena, dia_semana, van_id, posicao, vigencia_inicio) "
            f"select {sql_texto(rec_id)}, {sql_texto(empresa)}, {sql_texto(c['id'])}, '{freq}', {sql_texto(quinzena)}, {p.dia}, v.id, {posicao}, "
            f"'{inicio.isoformat()}' from public.van v where v.empresa_id = {sql_texto(empresa)} and v.nome = 'Van {p.van}';"
        )
        for n in range(1, c["pets"] + 1):
            pet_id = str(uuid.uuid5(NAMESPACE, f"{p.chave}|pet|{n}"))
            linhas.append(
                "insert into public.recorrencia_item (empresa_id, recorrencia_id, pet_id, servico_id) "
                f"select {sql_texto(empresa)}, {sql_texto(rec_id)}, {sql_texto(pet_id)}, s.id from public.servico s "
                f"where s.empresa_id = {sql_texto(empresa)} and s.nome = 'Banho';"
            )
        if problema:
            conferir.append({"cliente": c["nome"], "dia": NOMES_DIAS[p.dia], "van": f"Van {p.van}",
                             "semanas": "".join(sorted(p.semanas)), "problema": problema})
    conferir += repetidos_no_dia(posicoes)
    linhas += ["", "select public.projetar_agenda();", "commit;", ""]
    return "\n".join(linhas), conferir


# ---------------------------------------------------------------- linha de comando

def proxima_segunda(hoje: dt.date) -> dt.date:
    return hoje + dt.timedelta(days=(7 - hoje.weekday()) % 7 or 7)


def conferencia_do_mapa(linhas: list[dict]) -> list[dict]:
    """Sem --mapa: textos juntados e parecidos vão para a conferência."""
    saida = []
    for l in linhas:
        if "juntado com:" in l["observacao"]:
            saida.append({"cliente": l["cliente"], "dia": "", "van": "", "semanas": l["onde"],
                          "problema": f"texto \"{l['texto']}\" juntado com outros no mesmo cliente; se forem clientes "
                                      "diferentes, mude a coluna cliente no mapa"})
        if l["mesmo_cliente_que"]:
            saida.append({"cliente": l["cliente"], "dia": "", "van": "", "semanas": l["onde"],
                          "problema": f"texto \"{l['texto']}\" parecido com: {l['mesmo_cliente_que']}; se for o mesmo "
                                      "cliente, escreva o mesmo nome na coluna cliente do mapa"})
    return saida


def escrever_conferencia(caminho: Path, conferir: list[dict]) -> None:
    with open(caminho, "w", newline="", encoding="utf-8-sig") as f:
        w = csv.DictWriter(f, fieldnames=["cliente", "dia", "van", "semanas", "problema"], delimiter=";")
        w.writeheader()
        w.writerows(conferir)


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("planilha", type=Path)
    ap.add_argument("--mapa", type=Path, default=None,
                    help="mapa_agenda.csv editado; sem ele, só gera o mapa para editar (não gera SQL)")
    ap.add_argument("--inicio", type=dt.date.fromisoformat, default=None,
                    help="data de início das posições (padrão: próxima segunda)")
    ap.add_argument("--saida", type=Path, default=Path("dados/saida"))
    ap.add_argument("--empresa", default=EMPRESA)
    a = ap.parse_args(argv)

    celulas = ler_planilha(a.planilha)
    a.saida.mkdir(parents=True, exist_ok=True)
    ignorados_conf = lambda ign: [{"cliente": i["texto"], "dia": NOMES_DIAS[i["dia"]], "van": f"Van {i['van']}",  # noqa: E731
                                   "semanas": i["semana"], "problema": i["motivo"]} for i in ign]

    if a.mapa is None:
        destino = a.saida / "mapa_agenda.csv"
        if destino.exists():
            print(f"{destino} já existe e pode ter edições: não sobrescrevi. Para gerar o SQL, rode com "
                  f"--mapa {destino}. Para gerar um mapa novo, renomeie ou apague o atual.", file=sys.stderr)
            return 1
        linhas = montar_mapa(celulas)
        escrever_mapa(destino, linhas)
        _, ignorados = agrupar(celulas)
        conferir = conferencia_do_mapa(linhas) + ignorados_conf(ignorados)
        escrever_conferencia(a.saida / "conferencia_agenda.csv", conferir)
        clientes = len({chave_texto(l["cliente"]) for l in linhas})
        print(f"{len(linhas)} textos → {clientes} clientes sugeridos; {len(conferir)} itens para conferir.\n"
              f"Edite {destino} e rode de novo com --mapa {destino} para gerar o SQL.")
        return 0

    inicio = a.inicio or proxima_segunda(dt.date.today())
    mapa = ler_mapa(a.mapa)
    posicoes, ignorados = agrupar(celulas, mapa)
    sql, conferir = gerar(posicoes, inicio, a.empresa)
    conferir += ignorados_conf(ignorados)
    (a.saida / "migracao_agenda.sql").write_text(sql, encoding="utf-8")
    escrever_conferencia(a.saida / "conferencia_agenda.csv", conferir)
    clientes = len({p.chave for p in posicoes})
    print(f"{clientes} clientes, {len(posicoes)} posições, {len(conferir)} itens para conferir. Arquivos em {a.saida}/")
    return 0


if __name__ == "__main__":
    sys.exit(main())
