"""Testes do scripts/migrar_agenda.py com a amostra sintética. Rodar: python3 -m unittest discover scripts/testes"""
import contextlib
import csv
import datetime as dt
import io
import sys
import tempfile
import unittest
from pathlib import Path

RAIZ = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(RAIZ))
sys.path.insert(0, str(RAIZ / "amostras"))

import gerar_agenda_amostra  # noqa: E402
import migrar_agenda as m  # noqa: E402

# Edições que a Thábata e o Carlos fariam no mapa da amostra
EDICOES = {
    "MU USA OU SABADO": "Mu Usa",       # parecidos: é o mesmo cliente
    "OMICRON 2": "Omicron da Van 3",    # mesmo nome sugerido, mas são dois clientes
}


def ler_csv(caminho: Path) -> list[dict]:
    with open(caminho, encoding="utf-8-sig", newline="") as f:
        return list(csv.DictReader(f, delimiter=";"))


def editar_mapa(origem: Path, destino: Path, edicoes=EDICOES, sep=";", encoding="utf-8-sig") -> Path:
    linhas = ler_csv(origem)
    for l in linhas:
        if l["texto"] in edicoes:
            l["cliente"] = edicoes[l["texto"]]
    with open(destino, "w", encoding=encoding, newline="") as f:
        w = csv.DictWriter(f, fieldnames=list(linhas[0].keys()), delimiter=sep)
        w.writeheader()
        w.writerows(linhas)
    return destino


def silencioso(f, *a):
    with contextlib.redirect_stdout(io.StringIO()), contextlib.redirect_stderr(io.StringIO()):
        return f(*a)


class Sugestao(unittest.TestCase):
    def test_textos_no_formato_real(self):
        casos = [
            ("ANA TABOÃO 2", "Ana Taboão", 2, None),
            ("MICHELE (3)", "Michele", 3, None),
            ("DOMO PRIME T10 282 (2)RENATA", "Domo Prime T10 282 Renata", 2, None),
            ("DOMO PRIME T9 142 TANIA 2 ATÉ 11 PRONTO", "Domo Prime T9 142 Tania", 2, "até 11 pronto"),
            ("CERAMICA RESERVA T3 31 10 H 2", "Ceramica Reserva T3 31", 2, "às 10h"),
            ("CLEIDE ARIANE A PARTIR DAS 10H", "Cleide Ariane", 1, "a partir das 10h"),
            ("EDVIRGENS A PARTIR 13H", "Edvirgens", 1, "a partir das 13h"),
            ("JESSICA ATÉ AS 11:10H PRONTO", "Jessica", 1, "até as 11:10 pronto"),
            ("MOVIE A 138 YAS ATE 15:15 P", "Movie A 138 Yas", 1, "até 15:15 pronto"),
            ("PRESTIG B 34 APOS 13:30", "Prestig B 34", 1, "após 13:30"),
            ("M 676 entre 8h30-10h30", "M 676", 1, "entre 8h30-10h30"),
            ("LIFE T4 274 13:30 / 15:30", "Life T4 274", 1, "13:30 / 15:30"),
            ("RAFAELI 10 e 12:00", "Rafaeli", 1, "10 e 12:00"),
            ("D 185 14H", "D 185", 1, "às 14h"),
            ("ALFA T1 11", "Alfa T1 11", 1, None),        # 2 algarismos: é apartamento
            ("HELBOR T1 44", "Helbor T1 44", 1, None),
            ("Z2 74  3", "Z2 74", 3, None),
            ("ARIANE 2 NP", "Ariane Np", 2, None),
            ("ETA O'NEIL", "Eta O'Neil", 1, None),
            ("ELAINE JD SC GATO 21/11", "Elaine Jd Sc Gato 21/11", 1, None),  # data não é horário
        ]
        for texto, nome, pets, restricao in casos:
            s = m.sugerir(texto)
            self.assertEqual((s.nome, s.pets, s.restricao), (nome, pets, restricao), texto)

    def test_parecidos(self):
        self.assertTrue(m.parecidos("Mu Usa", "Mu Usa Ou Sabado"))
        self.assertTrue(m.parecidos("Renata Np", "Renata Nova Petropolis"))
        self.assertTrue(m.parecidos("Leda Chac Ing", "Leda Inglesa"))
        self.assertTrue(m.parecidos("N14", "Ceramica N14"))
        self.assertTrue(m.parecidos("Ceramica N 23", "N 23 Casa 242"))
        self.assertFalse(m.parecidos("Life T4 113", "Life T4 274"))  # apartamentos diferentes
        self.assertFalse(m.parecidos("Ana Taboão", "Andressa Taboão"))
        self.assertFalse(m.parecidos("D Cida", "D 154"))


class MigrarAgenda(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.tmp = tempfile.TemporaryDirectory()
        cls.dir = Path(cls.tmp.name)
        cls.planilha = gerar_agenda_amostra.gerar(cls.dir / "AGENDA.xlsx")
        cls.celulas = m.ler_planilha(cls.planilha)
        cls.posicoes, cls.ignorados = m.agrupar(cls.celulas)
        cls.por_nome = {}
        for p in cls.posicoes:
            cls.por_nome.setdefault(p.chave, p)
        cls.mapa_linhas = {l["texto"]: l for l in m.montar_mapa(cls.celulas)}

    @classmethod
    def tearDownClass(cls):
        cls.tmp.cleanup()

    def saida(self, nome: str) -> Path:
        d = self.dir / nome
        d.mkdir()
        return d

    # --- regras de frequência (mapa sugerido, sem edição)

    def test_semanal(self):
        p = self.por_nome["ALFA T1 11"]
        self.assertEqual((p.dia, p.van, min(p.posicoes)), (1, 1, 1))
        self.assertEqual(m.classificar(p), ("semanal", None, None))

    def test_pets_e_cidade(self):
        p = self.por_nome["BETA JD SC"]
        self.assertEqual(p.pets, 3)
        self.assertEqual(p.cidade, "São Caetano do Sul")
        self.assertEqual(min(p.posicoes), 2)

    def test_quinzenais(self):
        self.assertEqual(m.classificar(self.por_nome["GAMA NP"])[:2], ("quinzenal", "AC"))
        self.assertEqual(self.por_nome["GAMA NP"].bairro, "Nova Petrópolis")
        delta = self.por_nome["DELTA CASA"]
        self.assertEqual(m.classificar(delta)[:2], ("quinzenal", "BD"))
        self.assertEqual(delta.pets, 2)

    def test_verde_incompleto_vai_para_conferencia(self):
        freq, _, problema = m.classificar(self.por_nome["EPSILON"])
        self.assertEqual(freq, "semanal")
        self.assertIn("só nas semanas AB", problema)

    def test_verde_que_alterna_de_van_vira_duas_quinzenais(self):
        teta = [p for p in self.posicoes if p.chave == "TETA ALTERNA"]
        self.assertEqual(len(teta), 2)
        r = sorted((p.van, m.classificar(p)[:2]) for p in teta)
        self.assertEqual(r, [(1, ("quinzenal", "AC")), (3, ("quinzenal", "BD"))])
        self.assertTrue(all(m.classificar(p)[2] is None for p in teta))

    def test_outras_cores_ficam_de_fora(self):
        self.assertNotIn("ZETA MENSAL", self.por_nome)
        self.assertEqual([i["texto"] for i in self.ignorados], ["ZETA MENSAL"])
        self.assertNotIn("ZETA MENSAL", self.mapa_linhas)

    # --- texto que muda entre semanas

    def test_texto_com_horario_diferente_vira_um_cliente_semanal(self):
        iota = [p for p in self.posicoes if p.chave == "IOTA T4 274"]
        self.assertEqual(len(iota), 1)
        self.assertEqual(m.classificar(iota[0]), ("semanal", None, None))
        self.assertEqual(iota[0].restricao, "13:30 / 15:30; 14:30 / 15:30")
        self.assertIn("juntado com: IOTA T4 274 14:30 / 15:30", self.mapa_linhas["IOTA T4 274 13:30 / 15:30"]["observacao"])

    def test_maiusculas_diferentes_sao_o_mesmo_texto(self):
        self.assertEqual([t for t in self.mapa_linhas if t.upper() == "NU CASA 242"], ["NU CASA 242"])
        self.assertEqual(m.classificar(self.por_nome["NU CASA 242"])[:2], ("quinzenal", "AC"))
        self.assertEqual(self.mapa_linhas["NU CASA 242"]["onde"], "ter Van 1 AC")

    def test_mapa_sugere_restricao_pets_e_parecidos(self):
        self.assertEqual(self.mapa_linhas["LAMBDA A PARTIR DAS 10H"]["restricao_horario"], "a partir das 10h")
        self.assertEqual(self.mapa_linhas["LAMBDA A PARTIR DAS 10H"]["cliente"], "Lambda")
        self.assertEqual(self.mapa_linhas["KAPA TABOÃO 2"]["pets"], 2)
        self.assertEqual(self.mapa_linhas["MU USA"]["mesmo_cliente_que"], "Mu Usa Ou Sabado")
        self.assertEqual(self.mapa_linhas["MU USA OU SABADO"]["mesmo_cliente_que"], "Mu Usa")

    def test_mesmo_nome_em_duas_vans_no_mesmo_dia_vai_para_a_conferencia(self):
        _, conferir = m.gerar(self.posicoes, dt.date(2026, 12, 7))
        duas = [c for c in conferir if "duas vans" in c["problema"]]
        self.assertEqual(sorted((c["cliente"], c["semanas"]) for c in duas), [("Omicron", "A"), ("Omicron", "C")])

    # --- linha de comando: primeira passada (sem --mapa)

    def test_sem_mapa_gera_so_o_mapa_e_a_conferencia(self):
        d = self.saida("sem_mapa")
        self.assertEqual(silencioso(m.main, [str(self.planilha), "--saida", str(d)]), 0)
        self.assertEqual(sorted(x.name for x in d.iterdir()), ["conferencia_agenda.csv", "mapa_agenda.csv"])
        mapa = ler_csv(d / "mapa_agenda.csv")
        self.assertEqual(list(mapa[0].keys()), m.COLUNAS_MAPA)
        problemas = " ".join(c["problema"] for c in ler_csv(d / "conferencia_agenda.csv"))
        self.assertIn('"MU USA" parecido com: Mu Usa Ou Sabado', problemas)
        self.assertIn('"OMICRON 1" juntado com outros', problemas)
        self.assertIn('"IOTA T4 274 13:30 / 15:30" juntado com outros', problemas)
        # não sobrescreve um mapa que pode ter sido editado
        (d / "mapa_agenda.csv").write_text("editado", encoding="utf-8")
        self.assertEqual(silencioso(m.main, [str(self.planilha), "--saida", str(d)]), 1)
        self.assertEqual((d / "mapa_agenda.csv").read_text(encoding="utf-8"), "editado")

    # --- segunda passada (com o mapa editado)

    def rodar_com_mapa(self, nome, **kw):
        d = self.saida(nome)
        silencioso(m.main, [str(self.planilha), "--saida", str(d)])
        (d / "mapa_agenda.csv").rename(d / "sugerido.csv")
        editar_mapa(d / "sugerido.csv", d / "mapa_agenda.csv", **kw)
        self.assertEqual(silencioso(m.main, [str(self.planilha), "--saida", str(d), "--inicio", "2026-12-07",
                                             "--mapa", str(d / "mapa_agenda.csv")]), 0)
        return d

    def test_com_mapa_gera_sql(self):
        d = self.rodar_com_mapa("com_mapa")
        sql = (d / "migracao_agenda.sql").read_text(encoding="utf-8")
        self.assertTrue(sql.strip().startswith("--"))
        self.assertIn("begin;", sql)
        self.assertTrue(sql.rstrip().endswith("commit;"))
        # Alfa, Beta, Gama, Delta, Epsilon, Eta, Teta, Iota, Kapa, Lambda, Mu, Nu, Omicron, Omicron da Van 3
        self.assertEqual(sql.count("insert into public.cliente "), 14)
        self.assertEqual(sql.count("insert into public.recorrencia "), 15)  # Teta tem duas posições
        self.assertEqual(sql.count("insert into public.pet "), 19)  # Beta 3, Delta 2, Kapa 2, Omicron da Van 3 2
        self.assertIn("'Eta O''Neil'", sql)  # apóstrofo escapado
        self.assertIn("'Lambda', null, null, true, 'a partir das 10h'", sql)
        self.assertIn("'Mu Usa', null, null, true, null", sql)
        self.assertIn("'Iota T4 274', null, null, true, '13:30 / 15:30; 14:30 / 15:30');", sql)
        conferir = ler_csv(d / "conferencia_agenda.csv")
        self.assertFalse([c for c in conferir if "duas vans" in c["problema"]])
        self.assertEqual(sorted(c["cliente"] for c in conferir), ["Epsilon", "ZETA MENSAL"])

    def test_cliente_editado_junta_as_posicoes(self):
        mapa = m.ler_mapa(self.rodar_com_mapa("junta") / "mapa_agenda.csv")
        posicoes, _ = m.agrupar(self.celulas, mapa)
        mu = [p for p in posicoes if p.chave == "MU USA"]
        self.assertEqual(len(mu), 1)
        self.assertEqual(m.classificar(mu[0]), ("semanal", None, None))

    def test_atendimentos_por_semana_batem_com_as_celulas(self):
        # Com o mapa editado, cada aba gera uma visita por célula verde/azul, sem cliente repetido no dia.
        mapa = m.ler_mapa(self.rodar_com_mapa("semanas") / "mapa_agenda.csv")
        posicoes, _ = m.agrupar(self.celulas, mapa)
        for semana in "ABCD":
            esperadas = sorted((m.chave_texto(mapa[m.chave_texto(c.texto)].cliente), c.dia) for c in self.celulas
                               if c.semana == semana and c.cor in (m.VERDE, m.AZUL))
            geradas = [(p.chave, p.dia) for p in posicoes if semana in m.semanas_da_posicao(p)]
            # EPSILON (verde só em A e B) é a exceção conhecida: vira semanal e vai para a conferência
            geradas = [g for g in geradas if g[0] != "EPSILON"]
            esperadas = [e for e in esperadas if e[0] != "EPSILON"]
            self.assertEqual(sorted(geradas), esperadas, semana)
            self.assertEqual(len(geradas), len(set(geradas)), semana)

    def test_cliente_em_branco_fica_de_fora(self):
        d = self.rodar_com_mapa("branco", edicoes={**EDICOES, "LAMBDA A PARTIR DAS 10H": ""})
        sql = (d / "migracao_agenda.sql").read_text(encoding="utf-8")
        self.assertNotIn("'Lambda'", sql)
        self.assertIn("cliente em branco no mapa", (d / "conferencia_agenda.csv").read_text(encoding="utf-8-sig"))

    def test_mapa_salvo_pelo_excel_com_virgula_e_cp1252(self):
        d = self.saida("excel")
        silencioso(m.main, [str(self.planilha), "--saida", str(d)])
        editar_mapa(d / "mapa_agenda.csv", d / "excel.csv", sep=",", encoding="cp1252")
        mapa = m.ler_mapa(d / "excel.csv")
        self.assertEqual(mapa["KAPA TABOAO 2"].cliente, "Kapa Taboão")
        self.assertEqual(mapa["MU USA OU SABADO"].cliente, "Mu Usa")

    def test_pets_invalido_no_mapa(self):
        d = self.saida("invalido")
        (d / "m.csv").write_text("texto;cliente;pets;restricao_horario\nALFA;Alfa;dois;\n", encoding="utf-8")
        with self.assertRaises(SystemExit) as e:
            m.ler_mapa(d / "m.csv")
        self.assertIn("linha 2", str(e.exception))

    def test_texto_fora_do_mapa_entra_pela_sugestao_e_avisa(self):
        mapa = {k: v for k, v in m.mapa_sugerido(self.celulas).items() if k != "LAMBDA A PARTIR DAS 10H"}
        posicoes, ignorados = m.agrupar(self.celulas, mapa)
        self.assertIn("LAMBDA", {p.chave for p in posicoes})
        self.assertTrue(any("não está no mapa" in i["motivo"] for i in ignorados))

    def test_ids_estaveis(self):
        a, _ = m.gerar(self.posicoes, dt.date(2026, 12, 7))
        b, _ = m.gerar(self.posicoes, dt.date(2026, 12, 7))
        self.assertEqual(a, b)

    def test_proxima_segunda(self):
        self.assertEqual(m.proxima_segunda(dt.date(2026, 12, 3)), dt.date(2026, 12, 7))
        self.assertEqual(m.proxima_segunda(dt.date(2026, 12, 7)), dt.date(2026, 12, 14))


if __name__ == "__main__":
    unittest.main()
