"""Gera fatura_cartao_amostra.xlsx: fatura do cartão SINTÉTICA no formato usado pela Studio Pet Móvel (U24).

Colunas Data, Descrição, Valor, C/D; parcelas na descrição ("02 DE 04"); filtro no cabeçalho; resumo no fim com
fórmulas (total D, total C, D − C). Nenhum dado real. Total D = 1.024,70; total C = 59,90; D − C = 964,80.
Uso: python3 scripts/amostras/gerar_fatura_cartao_amostra.py
"""
from datetime import datetime
from pathlib import Path

from openpyxl import Workbook

LINHAS = [
    (datetime(2026, 11, 3), 'POSTO BOA VIAGEM', 250.00, 'D'),
    (datetime(2026, 11, 5), 'AUTO PECAS CENTRAL 02 DE 04', 180.50, 'D'),
    (datetime(2026, 11, 8), 'LOJA DO TOSADOR PARC 1/3', 99.90, 'D'),
    (datetime(2026, 11, 10), 'MERCADO EXEMPLO', 59.90, 'D'),
    (datetime(2026, 11, 12), 'ESTORNO MERCADO EXEMPLO', 59.90, 'C'),
    (datetime(2026, 11, 20), 'ESTACIONAMENTO MODELO', 34.40, 'D'),
    (datetime(2026, 11, 25), 'POSTO BOA VIAGEM', 400.00, 'D'),
]


def gerar(destino: Path) -> None:
    wb = Workbook()
    ws = wb.active
    ws.title = 'Fatura'
    ws.append(['Data', 'Descrição', 'Valor', 'C/D'])
    for data, desc, valor, cd in LINHAS:
        ws.append([data, desc, valor, cd])
        ws.cell(ws.max_row, 1).number_format = 'DD/MM/YYYY'
        ws.cell(ws.max_row, 3).number_format = '#,##0.00'
    fim = ws.max_row
    ws.auto_filter.ref = f'A1:D{fim}'
    ws.append([])
    ws.append(['', 'Total D', f'=SUMIF(D2:D{fim},"D",C2:C{fim})'])
    ws.append(['', 'Total C', f'=SUMIF(D2:D{fim},"C",C2:C{fim})'])
    ws.append(['', 'D − C', f'=C{fim + 2}-C{fim + 3}'])
    wb.save(destino)


if __name__ == '__main__':
    gerar(Path(__file__).with_name('fatura_cartao_amostra.xlsx'))
