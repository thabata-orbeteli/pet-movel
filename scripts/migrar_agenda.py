#!/usr/bin/env python3
"""Migra a AGENDA.xlsx para o banco: clientes, pets e recorrências (posições-padrão).

Uso:
    python3 scripts/migrar_agenda.py dados/AGENDA.xlsx --inicio 2026-12-07 --saida dados/saida

Gera (sem tocar no banco):
    <saida>/migracao_agenda.sql      — transação para rodar no SQL Editor do Supabase (ou psql)
    <saida>/conferencia_agenda.csv   — casos para o Carlos conferir

Como a planilha é lida (abas "A", "B", "C" e "D" = semanas do ciclo):
    - 6 blocos de dias, segunda a sábado, cada um com 3 colunas (VAN 01, VAN 02, VAN 03);
    - da linha 5 em diante, um cliente por célula, na ordem do dia (posição);
    - verde = semanal, azul = quinzenal; outras cores (mensais, avulsos) ficam de fora;
    - "(n)" = quantidade de pets; "SC" = São Caetano do Sul; "NP" = Nova Petrópolis (bairro).
O mesmo texto na mesma van e dia é o mesmo cliente. Comentários e outras cores são ignorados.
Verde que aparece só em A+C ou só em B+D (cliente semanal que alterna de van) vira posição
quinzenal daquela van: o cliente fica com duas posições quinzenais, uma em cada van.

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


@dataclass
class Celula:
    semana: str
    dia: int
    van: int  # 1..3
    posicao: int
    texto: str
    cor: str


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


def sem_acento(t: str) -> str:
    return "".join(ch for ch in unicodedata.normalize("NFD", t) if unicodedata.category(ch) != "Mn")


def interpretar(texto: str) -> tuple[str, str, int, str | None, str | None]:
    """Devolve (chave, nome limpo, pets, bairro, cidade)."""
    nome = re.sub(r"\s+", " ", texto).strip()
    pets = 1
    m = re.search(r"\((\d{1,2})\)", nome)
    if m:
        pets = max(1, int(m.group(1)))
        nome = (nome[: m.start()] + nome[m.end():]).strip()
        nome = re.sub(r"\s+", " ", nome)
    palavras = sem_acento(nome).upper().split(" ")
    bairro = "Nova Petrópolis" if "NP" in palavras else None
    cidade = "São Caetano do Sul" if "SC" in palavras or "SCSUL" in palavras or "SCS" in palavras else None
    chave = sem_acento(nome).upper()
    return chave, nome, pets, bairro, cidade


def agrupar(celulas: list[Celula]) -> tuple[list[Posicao], list[dict]]:
    """Junta as células do mesmo cliente (texto) na mesma van e dia. Devolve posições e ignorados."""
    grupos: dict[tuple, Posicao] = {}
    ignorados: list[dict] = []
    for c in celulas:
        if c.cor not in (VERDE, AZUL):
            ignorados.append({"motivo": "cor não é verde nem azul (mensal/avulso: entra à mão)", "texto": c.texto.strip(),
                              "semana": c.semana, "dia": c.dia, "van": c.van, "posicao": c.posicao})
            continue
        chave, nome, pets, bairro, cidade = interpretar(c.texto)
        k = (chave, c.dia, c.van)
        p = grupos.get(k)
        if p is None:
            p = grupos[k] = Posicao(chave, nome, pets, c.dia, c.van, c.cor, bairro=bairro, cidade=cidade)
        p.semanas.add(c.semana)
        p.posicoes.append(c.posicao)
        p.pets = max(p.pets, pets)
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


def sql_texto(t: str | None) -> str:
    return "null" if t is None else "'" + t.replace("'", "''") + "'"


def gerar(posicoes: list[Posicao], inicio: dt.date, empresa: str = EMPRESA) -> tuple[str, list[dict]]:
    """SQL da migração e lista de conferência."""
    conferir: list[dict] = []
    clientes: dict[str, dict] = {}  # um cliente por texto, mesmo que apareça em vários dias
    for p in sorted(posicoes, key=lambda x: (x.chave, x.dia, x.van)):
        c = clientes.setdefault(p.chave, {"id": str(uuid.uuid5(NAMESPACE, p.chave)), "nome": p.nome.title(),
                                          "pets": p.pets, "bairro": p.bairro, "cidade": p.cidade})
        c["pets"] = max(c["pets"], p.pets)

    linhas = [
        "-- Migração da AGENDA.xlsx gerada por scripts/migrar_agenda.py",
        f"-- {len(clientes)} clientes, {len(posicoes)} posições-padrão, a partir de {inicio.isoformat()}",
        "-- Rodar uma vez só, no SQL Editor do Supabase. Clientes ficam marcados para completar endereço;",
        "-- pets entram como \"Pet 1\", \"Pet 2\"… (Cão, porte M, Banho) para o Carlos acertar na ficha.",
        "begin;",
        "",
        "create temporary table _m (chave text primary key, id uuid) on commit drop;",
    ]
    for chave, c in sorted(clientes.items()):
        linhas.append(
            "insert into public.cliente (id, empresa_id, nome, bairro, cidade, completar_endereco, recado_equipe) values "
            f"({sql_texto(c['id'])}, {sql_texto(empresa)}, {sql_texto(c['nome'])}, {sql_texto(c['bairro'])}, "
            f"{sql_texto(c['cidade'])}, true, null);"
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
    linhas += ["", "select public.projetar_agenda();", "commit;", ""]
    return "\n".join(linhas), conferir


NOMES_DIAS = {1: "segunda", 2: "terça", 3: "quarta", 4: "quinta", 5: "sexta", 6: "sábado"}


def proxima_segunda(hoje: dt.date) -> dt.date:
    return hoje + dt.timedelta(days=(7 - hoje.weekday()) % 7 or 7)


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("planilha", type=Path)
    ap.add_argument("--inicio", type=dt.date.fromisoformat, default=None,
                    help="data de início das posições (padrão: próxima segunda)")
    ap.add_argument("--saida", type=Path, default=Path("dados/saida"))
    ap.add_argument("--empresa", default=EMPRESA)
    a = ap.parse_args(argv)

    inicio = a.inicio or proxima_segunda(dt.date.today())
    celulas = ler_planilha(a.planilha)
    posicoes, ignorados = agrupar(celulas)
    sql, conferir = gerar(posicoes, inicio, a.empresa)
    for i in ignorados:
        conferir.append({"cliente": i["texto"], "dia": NOMES_DIAS[i["dia"]], "van": f"Van {i['van']}",
                         "semanas": i["semana"], "problema": i["motivo"]})

    a.saida.mkdir(parents=True, exist_ok=True)
    (a.saida / "migracao_agenda.sql").write_text(sql, encoding="utf-8")
    with open(a.saida / "conferencia_agenda.csv", "w", newline="", encoding="utf-8-sig") as f:
        w = csv.DictWriter(f, fieldnames=["cliente", "dia", "van", "semanas", "problema"], delimiter=";")
        w.writeheader()
        w.writerows(conferir)
    clientes = len({p.chave for p in posicoes})
    print(f"{clientes} clientes, {len(posicoes)} posições, {len(conferir)} itens para conferir. Arquivos em {a.saida}/")
    return 0


if __name__ == "__main__":
    sys.exit(main())
