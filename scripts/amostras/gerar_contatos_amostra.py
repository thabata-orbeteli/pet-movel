#!/usr/bin/env python3
"""Gera amostras sintéticas (nomes e números inventados) para testar scripts/importar_contatos.py:
contatos_amostra.vcf, contatos_amostra.csv (Google Contatos em inglês) e clientes_amostra.csv."""
import csv
from pathlib import Path

AQUI = Path(__file__).resolve().parent

# cliente_id, cliente_nome, condominio_nome, torre, apto, pets, tem_contato, contato_whatsapp
CLIENTES = [
    ("a0000000-0000-4000-8000-000000000001", "Priscila", "Swiss Park", "L", "622", "Thor", "false", ""),
    ("a0000000-0000-4000-8000-000000000002", "Bruno Teixeira", "Residencial Atlântico", "", "88", "Mel|Zeca", "false", ""),
    ("a0000000-0000-4000-8000-000000000003", "Cida", "Jardim das Flores", "B", "31", "Lulu", "false", ""),
    ("a0000000-0000-4000-8000-000000000004", "Marta", "Vila Real", "A", "11", "Fred", "false", ""),
    ("a0000000-0000-4000-8000-000000000005", "Marta", "Park Azul", "C", "52", "Bela", "false", ""),
    ("a0000000-0000-4000-8000-000000000006", "Otávio D'Ávila", "Solar das Palmeiras", "", "7", "Nina", "true", "+5511988887777"),
    ("a0000000-0000-4000-8000-000000000007", "Helena Prado", "", "", "", "Pipoca", "false", ""),
    # Formato real: clientes migrados da AGENDA têm o texto da célula como nome e pets "Pet 1", "Pet 2"
    ("a0000000-0000-4000-8000-000000000008", "Life T4 274", "", "", "", "Pet 1", "false", ""),
    ("a0000000-0000-4000-8000-000000000009", "R 898 Rafaela Cíci", "", "", "", "Pet 1|Pet 2", "false", ""),
    ("a0000000-0000-4000-8000-000000000010", "Ana Jd Sc", "", "", "", "Pet 1", "false", ""),
]

# vCard 3.0: nome com acento em UTF-8, linha dobrada, vários TEL, quoted-printable (2.1) e um contato sem relação
VCF = """BEGIN:VCARD
VERSION:3.0
FN:Priscila Swiss L622
N:Swiss L622;Priscila;;;
TEL;TYPE=HOME,VOICE:(11) 3333-4444
TEL;TYPE=CELL:(11) 98888-1111
END:VCARD
BEGIN:VCARD
VERSION:3.0
FN:Thor Priscila
TEL;TYPE=CELL:11 98888-1111
END:VCARD
BEGIN:VCARD
VERSION:3.0
FN:Bruno Res Atlân
 tico 88
TEL;TYPE=CELL:+55 21 97777-2222
TEL;TYPE=WORK:011 96666-3333
END:VCARD
BEGIN:VCARD
VERSION:2.1
N;CHARSET=UTF-8;ENCODING=QUOTED-PRINTABLE:Lulu;Dona Cida;;;
FN;CHARSET=UTF-8;ENCODING=QUOTED-PRINTABLE:Dona Cida Lulu
TEL;CELL;PREF:11955554444
END:VCARD
BEGIN:VCARD
VERSION:3.0
FN:Marta
TEL;TYPE=CELL:11 94444-5555
END:VCARD
BEGIN:VCARD
VERSION:3.0
FN:Otávio Ávila Solar
TEL;TYPE=CELL:11 93333-6666
END:VCARD
BEGIN:VCARD
VERSION:3.0
FN:Helena Prado
TEL;TYPE=CELL:3322-1100
END:VCARD
BEGIN:VCARD
VERSION:3.0
FN:Mariana Life 274
TEL;TYPE=CELL:11 91234-5678
END:VCARD
BEGIN:VCARD
VERSION:3.0
FN:RAFAELA R898 BOLINHA
TEL;TYPE=CELL:11 92345-6789
END:VCARD
BEGIN:VCARD
VERSION:3.0
FN:Ana JD SC
TEL;TYPE=CELL:11 93456-7890
END:VCARD
BEGIN:VCARD
VERSION:3.0
FN:Mecânico do Zé
TEL;TYPE=CELL:11 92222-7777
END:VCARD
"""

CSV_CONTATOS = [
    ["Name", "Given Name", "Family Name", "Phone 1 - Type", "Phone 1 - Value", "Phone 2 - Type", "Phone 2 - Value"],
    ["Marta Park Azul C52", "Marta", "Park Azul C52", "Mobile", "+55 11 91111-2222", "Home", "(11) 2222-3333"],
    ["Zeca Bruno", "Zeca", "Bruno", "Mobile", "11981112222 ::: 11972223333", "", ""],
    ["", "Helena", "Prado", "Mobile", "11 97777-8888", "", ""],
    ["Entregador d'Água", "", "", "Mobile", "11 90000-1234", "", ""],
]


def gerar(destino: Path = AQUI) -> list[Path]:
    destino.mkdir(parents=True, exist_ok=True)
    vcf = destino / "contatos_amostra.vcf"
    vcf.write_text(VCF, encoding="utf-8")
    csv_c = destino / "contatos_amostra.csv"
    with open(csv_c, "w", newline="", encoding="utf-8") as f:
        csv.writer(f).writerows(CSV_CONTATOS)
    csv_cl = destino / "clientes_amostra.csv"
    with open(csv_cl, "w", newline="", encoding="utf-8") as f:
        w = csv.writer(f)
        w.writerow(["cliente_id", "cliente_nome", "condominio_nome", "torre", "apto", "pets", "tem_contato", "contato_whatsapp"])
        w.writerows(CLIENTES)
    return [vcf, csv_c, csv_cl]


if __name__ == "__main__":
    for p in gerar():
        print(p)
