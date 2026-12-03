"""Testes do scripts/importar_contatos.py com amostras sintéticas. Rodar: python3 -m unittest discover scripts/testes"""
import sys
import tempfile
import unittest
from pathlib import Path

RAIZ = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(RAIZ))
sys.path.insert(0, str(RAIZ / "amostras"))

import gerar_contatos_amostra  # noqa: E402
import importar_contatos as ic  # noqa: E402


def cliente(n, nome, condo="", torre="", apto="", pets=(), tem=False, whats=""):
    return ic.Cliente(f"b0000000-0000-4000-8000-{n:012d}", nome, condo, torre, apto, list(pets), tem, whats)


def contato(nome, *numeros):
    return ic.Contato(nome, [ic.Telefone(n, {"cell"}) for n in numeros])


class Telefone(unittest.TestCase):
    def test_formatos_validos(self):
        for bruto in ["+55 11 98888-1111", "(11) 98888-1111", "11988881111", "011 98888-1111", "5511988881111",
                      "+55 (11) 9 8888 1111", "0119 88881111", "tel:+5511988881111"]:
            self.assertEqual(ic.limpar_telefone(bruto), ("+5511988881111", None), bruto)

    def test_sem_o_nono_digito_ganha_o_9(self):
        self.assertEqual(ic.limpar_telefone("(21) 8888-1111"), ("+5521988881111", None))

    def test_invalidos(self):
        casos = {"98888-1111": "sem DDD", "3322-1100": "sem DDD", "(11) 3333-4444": "telefone fixo",
                 "+1 415 555 0100": "número estrangeiro", "abc": "sem dígitos", "1198881": "tamanho inválido",
                 "(11) 88888-1111": "número de 9 dígitos que não começa com 9"}
        for bruto, motivo in casos.items():
            n, m = ic.limpar_telefone(bruto)
            self.assertIsNone(n, bruto)
            self.assertEqual(m, motivo, bruto)

    def test_resultado_passa_no_check_do_banco(self):
        import re
        n, _ = ic.limpar_telefone("(11) 98888-1111")
        self.assertRegex(n, r"^\+55[1-9][0-9]{9,10}$")
        self.assertIsNotNone(re.match(r"^\+55[1-9][0-9]{9,10}$", n))


class Leitura(unittest.TestCase):
    def test_vcf_linha_dobrada_e_varios_tel(self):
        texto = ("BEGIN:VCARD\r\nVERSION:3.0\r\nFN:Bruno Res Atlân\r\n tico 88\r\n"
                 "TEL;TYPE=WORK:011 96666-3333\r\nTEL;TYPE=CELL,VOICE:+55 21 97777-2222\r\nEND:VCARD\r\n")
        [c] = ic.ler_vcf(texto)
        self.assertEqual(c.nome, "Bruno Res Atlântico 88")
        self.assertEqual([t.bruto for t in c.telefones], ["011 96666-3333", "+55 21 97777-2222"])
        self.assertFalse(c.telefones[0].e_celular)
        self.assertTrue(c.telefones[1].e_celular)

    def test_vcf_quoted_printable_utf8_e_n(self):
        texto = ("BEGIN:VCARD\nVERSION:2.1\nFN;CHARSET=UTF-8;ENCODING=QUOTED-PRINTABLE:Jos=C3=A9 =\n"
                 "Ara=C3=BAjo\nTEL;CELL;PREF:11955554444\nEND:VCARD\n"
                 "BEGIN:VCARD\nVERSION:3.0\nN:Silva;Ana;;;\nitem1.TEL:11 91111-2222\nitem1.X-ABLabel:WhatsApp\nEND:VCARD\n")
        a, b = ic.ler_vcf(texto)
        self.assertEqual(a.nome, "José Araújo")
        self.assertTrue(a.telefones[0].e_celular)
        self.assertEqual(b.nome, "Ana Silva")
        self.assertTrue(b.telefones[0].e_celular)

    def test_csv_ingles(self):
        texto = ("Name,Given Name,Family Name,Phone 1 - Type,Phone 1 - Value,Phone 2 - Type,Phone 2 - Value\n"
                 "Thor Priscila,Thor,Priscila,Home,1133334444,Mobile,11988881111\n"
                 ",Ana,Souza,Mobile,11977776666 ::: 11966665555,,\n")
        a, b = ic.ler_csv_google(texto)
        self.assertEqual(a.nome, "Thor Priscila")
        self.assertEqual([(t.bruto, t.e_celular) for t in a.telefones], [("1133334444", False), ("11988881111", True)])
        self.assertEqual(b.nome, "Ana Souza")
        self.assertEqual([t.bruto for t in b.telefones], ["11977776666", "11966665555"])

    def test_csv_portugues_com_ponto_e_virgula(self):
        texto = ("Nome;Nome próprio;Sobrenome;Telefone 1 - Tipo;Telefone 1 - Valor\n"
                 "Dona Cida Lulu;Cida;Lulu;Celular;(11) 95555-4444\n"
                 ";Maria;Lima;Casa;1122223333\n")
        a, b = ic.ler_csv_google(texto)
        self.assertEqual(a.nome, "Dona Cida Lulu")
        self.assertTrue(a.telefones[0].e_celular)
        self.assertEqual(b.nome, "Maria Lima")
        self.assertFalse(b.telefones[0].e_celular)

    def test_csv_sem_colunas_de_telefone(self):
        with self.assertRaises(SystemExit):
            ic.ler_csv_google("Name,Email\nAna,a@b.c\n")


class Casamento(unittest.TestCase):
    def setUp(self):
        self.cl = [
            cliente(1, "Priscila", "Swiss Park", "L", "622", ["Thor"]),
            cliente(2, "Bruno Teixeira", "Residencial Atlântico", "", "88", ["Mel", "Zeca"]),
            cliente(3, "Cida", "Jardim das Flores", "B", "31", ["Lulu"]),
            cliente(4, "Marta", "Vila Real", "A", "11", ["Fred"]),
            cliente(5, "Marta", "Park Azul", "C", "52", ["Bela"]),
        ]

    def casa(self, nome):
        return ic.casar(contato(nome, "11988881111"), self.cl)

    def test_certos(self):
        for nome, esperado in [("Priscila Swiss L622", 1), ("Thor Priscila", 1), ("Bruno Res Atlântico 88", 2),
                               ("Dona Cida Lulu", 3), ("PRISCILA", 1), ("Marta Park Azul C52", 5), ("Marta vila real", 4)]:
            r = self.casa(nome)
            self.assertEqual(r.status, "casado", nome)
            self.assertEqual(r.cliente.id, self.cl[esperado - 1].id, nome)

    def test_empate_vai_para_conferencia_com_candidatos(self):
        r = self.casa("Marta")
        self.assertEqual(r.status, "duvidoso")
        self.assertEqual({p.cliente.id for p in r.candidatos}, {self.cl[3].id, self.cl[4].id})

    def test_fraco_e_sem_relacao(self):
        self.assertEqual(self.casa("Zeca Bruno").status, "duvidoso")  # pet + parte do nome, sem contexto
        self.assertEqual(self.casa("Mecânico do Zé").status, "sem")

    def test_cliente_que_ja_tem_contato_vai_para_conferencia(self):
        cl = [cliente(1, "Otávio", "Solar", "", "7", ["Nina"], tem=True, whats="+5511988887777")]
        ins, conf, _ = ic.processar([contato("Otávio Solar", "11 93333-6666")], cl)
        self.assertEqual(ins, [])
        self.assertEqual(len(conf), 1)
        self.assertIn("já tem contato; conferir número +5511933336666", conf[0]["motivo"])
        self.assertIn("+5511988887777", conf[0]["motivo"])
        # mesmo número já cadastrado: nada a conferir
        ins, conf, _ = ic.processar([contato("Otávio Solar", "11 98888-7777")], cl)
        self.assertEqual((ins, conf), ([], []))

    def test_dois_contatos_mesmo_cliente_numeros_diferentes(self):
        ins, conf, _ = ic.processar([contato("Priscila Swiss", "11 98888-1111"), contato("Thor Priscila", "11 97777-2222")], self.cl)
        self.assertEqual(ins, [])
        self.assertEqual(len(conf), 2)
        # mesmo número: um só insert
        ins, conf, _ = ic.processar([contato("Priscila Swiss", "11 98888-1111"), contato("Thor Priscila", "11988881111")], self.cl)
        self.assertEqual(len(ins), 1)
        self.assertEqual(conf, [])

    def test_varios_numeros_prefere_celular_e_anota_os_outros(self):
        c = ic.Contato("Priscila Swiss", [ic.Telefone("11 3333-4444", {"home"}), ic.Telefone("11 97777-2222", {"work"}),
                                           ic.Telefone("11 98888-1111", {"mobile"})])
        self.assertEqual(ic.escolher_numero(c), ("+5511988881111", ["+5511977772222"], ["11 3333-4444 (telefone fixo)"]))
        c2 = ic.Contato("X", [ic.Telefone("11 97777-2222"), ic.Telefone("11 98888-1111")])
        self.assertEqual(ic.escolher_numero(c2)[0], "+5511977772222")
        ins, conf, _ = ic.processar([c], self.cl)
        self.assertEqual(ins[0][1], "+5511988881111")
        self.assertIn("outros números", conf[0]["motivo"])

    def test_sem_numero_valido_vai_para_conferencia(self):
        ins, conf, _ = ic.processar([contato("Priscila Swiss", "3322-1100")], self.cl)
        self.assertEqual(ins, [])
        self.assertIn("não há número de WhatsApp válido", conf[0]["motivo"])


class FormatoReal(unittest.TestCase):
    """Clientes migrados da AGENDA: nome = texto da célula, pets "Pet 1"…"""

    def setUp(self):
        self.cl = [
            cliente(1, "Life T4 274", pets=["Pet 1"]),
            cliente(2, "Life T4 113", pets=["Pet 1"]),
            cliente(3, "R 898 Rafaela Cíci", pets=["Pet 1", "Pet 2"]),
            cliente(4, "Priscila", "Swiss Park", "L", "622", ["Thor"]),
        ]

    def test_casa_pelas_palavras_do_nome_migrado(self):
        for nome, esperado in [("Mariana Life 274", 1), ("Mariana Life T4 274", 1), ("Ana Life T4 113", 2),
                               ("Rafaela R898", 3), ("Rafaela 898", 3)]:
            r = ic.casar(contato(nome, "11988881111"), self.cl)
            self.assertEqual(r.status, "casado", nome)
            self.assertEqual(r.cliente.id, self.cl[esperado - 1].id, nome)

    def test_apto_diferente_nao_casa(self):
        self.assertNotEqual(ic.casar(contato("Mariana Life 999", "11988881111"), self.cl).status, "casado")

    def test_nome_do_contato_sem_endereco_nem_pet(self):
        casos = [
            ("Mariana Life T4 274", 0, "Mariana"),
            ("MARIANA LIFE 274", 0, "Mariana"),
            ("Rafaela R898", 2, "Rafaela"),
            ("Priscila Swiss L622", 3, "Priscila"),
            ("Thor Priscila", 3, "Priscila"),
            ("Dona Priscila Jd", 3, "Priscila"),
            ("Life T4 274", 0, "Life T4 274"),  # não sobrou nome de pessoa: vai o do cliente
        ]
        for celular, i, esperado in casos:
            self.assertEqual(ic.nome_do_contato(celular, self.cl[i]), esperado, celular)

    def test_primeiro_nome_do_lembrete_e_de_pessoa(self):
        ins, _, _ = ic.processar([contato("Mariana Life T4 274", "11 91234-5678")], self.cl)
        self.assertEqual([(c.id, n, nome) for c, n, nome in ins], [(self.cl[0].id, "+5511912345678", "Mariana")])
        sql = ic.gerar_sql(ins)
        self.assertIn("'Mariana', '+5511912345678'", sql)


class Saida(unittest.TestCase):
    def test_sql_com_aspas_escapadas_e_transacao(self):
        cl = cliente(1, "Otávio D'Ávila", "Solar", "", "7", ["Nina"])
        sql = ic.gerar_sql([(cl, "+5511933336666")], "00000000-0000-0000-0000-000000000009")
        self.assertIn("'Otávio D''Ávila'", sql)
        self.assertIn("'00000000-0000-0000-0000-000000000009'", sql)
        self.assertIn("null, true, true, true", sql)
        self.assertTrue(sql.index("begin;") < sql.index("insert into public.contato")
                        < sql.index("priv.garantir_principal") < sql.rindex("commit;"))
        self.assertTrue(sql.rstrip().endswith("commit;"))

    def test_sql_sem_insercoes_nao_chama_garantir_principal(self):
        sql = ic.gerar_sql([])
        self.assertIn("begin;", sql)
        self.assertNotIn("garantir_principal", sql)

    def test_empresa_invalida(self):
        with self.assertRaises(SystemExit):
            ic.gerar_sql([], "x'; drop table cliente; --")

    def test_ponta_a_ponta_com_amostras(self):
        with tempfile.TemporaryDirectory() as tmp:
            vcf, csv_c, clientes = gerar_contatos_amostra.gerar(Path(tmp))
            for arq in (vcf, csv_c):
                saida = Path(tmp) / arq.suffix[1:]
                self.assertEqual(ic.main([str(arq), str(clientes), "--saida", str(saida)]), 0)
                sql = (saida / "importacao_contatos.sql").read_text(encoding="utf-8")
                self.assertIn("begin;", sql)
                self.assertTrue((saida / "conferencia_contatos.csv").exists())
            sql = (Path(tmp) / "vcf" / "importacao_contatos.sql").read_text(encoding="utf-8")
            self.assertEqual(sql.count("insert into public.contato"), 6)
            # clientes migrados da AGENDA: o contato leva o nome da pessoa, não o texto da célula
            self.assertIn("::uuid, 'Mariana', '+5511912345678'", sql)
            self.assertIn("::uuid, 'Rafaela Bolinha', '+5511923456789'", sql)
            self.assertIn("::uuid, 'Ana', '+5511934567890'", sql)
            self.assertNotIn("'Life T4 274', '+55", sql)
            conf = (Path(tmp) / "vcf" / "conferencia_contatos.csv").read_text(encoding="utf-8-sig")
            self.assertIn("mais de um cliente possível", conf)
            self.assertIn("já tem contato", conf)


if __name__ == "__main__":
    unittest.main()
