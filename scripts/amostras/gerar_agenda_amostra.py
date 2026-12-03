#!/usr/bin/env python3
"""Gera uma AGENDA.xlsx sintética (nomes inventados) no mesmo formato da real, para os testes."""
from pathlib import Path

VERDE, AZUL, ROSA = "FF00FF00", "FF00FFFF", "FFD5A6BD"
DIAS = {1: 1, 2: 5, 3: 9, 4: 13, 5: 17, 6: 21}

# (abas, dia, van, linha, texto, cor)
CELULAS = [
    ("ABCD", 1, 1, 5, "ALFA T1 11", VERDE),            # semanal, segunda, Van 1, 1º
    ("ABCD", 1, 1, 6, "BETA JD SC (3)", VERDE),        # semanal, 3 pets, São Caetano
    ("AC", 2, 2, 5, "GAMA NP", AZUL),                  # quinzenal A+C, terça, Van 2
    ("BD", 2, 2, 5, "DELTA CASA 2", AZUL),             # quinzenal B+D no mesmo lugar
    ("AB", 3, 3, 5, "EPSILON", VERDE),                 # verde só em A e B: conferir
    ("A", 4, 1, 5, "ZETA MENSAL", ROSA),               # rosa: fica de fora
    ("ABCD", 6, 3, 7, "ETA O'NEIL", VERDE),            # apóstrofo no nome
    ("AC", 5, 1, 5, "TETA ALTERNA", VERDE),            # semanal que alterna de van:
    ("BD", 5, 3, 6, "TETA ALTERNA", VERDE),            #   Van 1 em A+C, Van 3 em B+D
    # Formato real: o texto muda entre as semanas, horário e nº de pets no meio do nome
    ("AC", 4, 2, 5, "IOTA T4 274 13:30 / 15:30", VERDE),  # mesmo cliente, horário diferente
    ("BD", 4, 2, 5, "IOTA T4 274 14:30 / 15:30", VERDE),  #   em A+C e em B+D: semanal
    ("AC", 4, 3, 5, "KAPA TABOÃO 2", AZUL),             # número solto = 2 pets
    ("ABCD", 6, 1, 5, "LAMBDA A PARTIR DAS 10H", VERDE),  # restrição de horário
    ("AC", 1, 2, 5, "MU USA", VERDE),                  # parecidos: o mapa decide se é o mesmo
    ("BD", 1, 2, 5, "MU USA OU SABADO", VERDE),
    ("A", 2, 1, 5, "NU CASA 242", AZUL),               # só maiúsculas mudam: mesmo texto
    ("C", 2, 1, 5, "NU casa 242", AZUL),
    ("AC", 5, 2, 5, "OMICRON 1", VERDE),               # mesmo nome sugerido em duas vans no mesmo
    ("AC", 5, 3, 7, "OMICRON 2", VERDE),               #   dia: são dois clientes (o mapa separa)
]


def gerar(destino: Path) -> Path:
    import openpyxl
    from openpyxl.styles import PatternFill

    wb = openpyxl.Workbook()
    wb.remove(wb.active)
    for aba in "ABCD":
        ws = wb.create_sheet(aba)
        ws["B1"], ws["C1"] = "Semana", "2026-03-02"
        for col in DIAS.values():
            for v in range(3):
                ws.cell(4, col + v, f"VAN 0{v + 1}")
    wb.create_sheet("LANÇAMENTOS PROX. SEMANA")
    for abas, dia, van, linha, texto, cor in CELULAS:
        for aba in abas:
            c = wb[aba].cell(linha, DIAS[dia] + van - 1, texto)
            c.fill = PatternFill("solid", fgColor=cor)
    destino.parent.mkdir(parents=True, exist_ok=True)
    wb.save(destino)
    return destino


if __name__ == "__main__":
    print(gerar(Path(__file__).with_name("agenda_amostra.xlsx")))
