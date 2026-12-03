"""Testes do scripts/migrar_agenda.py com a amostra sintética. Rodar: python3 -m unittest discover scripts/testes"""
import datetime as dt
import sys
import tempfile
import unittest
from pathlib import Path

RAIZ = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(RAIZ))
sys.path.insert(0, str(RAIZ / "amostras"))

import gerar_agenda_amostra  # noqa: E402
import migrar_agenda as m  # noqa: E402


class MigrarAgenda(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.tmp = tempfile.TemporaryDirectory()
        planilha = gerar_agenda_amostra.gerar(Path(cls.tmp.name) / "AGENDA.xlsx")
        cls.celulas = m.ler_planilha(planilha)
        cls.posicoes, cls.ignorados = m.agrupar(cls.celulas)
        cls.por_nome = {p.chave: p for p in cls.posicoes}

    @classmethod
    def tearDownClass(cls):
        cls.tmp.cleanup()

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
        self.assertEqual(m.classificar(self.por_nome["DELTA CASA 2"])[:2], ("quinzenal", "BD"))

    def test_verde_incompleto_vai_para_conferencia(self):
        freq, _, problema = m.classificar(self.por_nome["EPSILON"])
        self.assertEqual(freq, "semanal")
        self.assertIn("só nas semanas AB", problema)

    def test_outras_cores_ficam_de_fora(self):
        self.assertNotIn("ZETA MENSAL", self.por_nome)
        self.assertEqual([i["texto"] for i in self.ignorados], ["ZETA MENSAL"])

    def test_sql(self):
        sql, conferir = m.gerar(self.posicoes, dt.date(2026, 12, 7))
        self.assertTrue(sql.strip().startswith("--"))
        self.assertIn("begin;", sql)
        self.assertTrue(sql.rstrip().endswith("commit;"))
        self.assertEqual(sql.count("insert into public.cliente "), 6)
        self.assertEqual(sql.count("insert into public.recorrencia "), 6)
        self.assertEqual(sql.count("insert into public.pet "), 8)  # BETA tem 3
        self.assertIn("'Eta O''Neil'", sql)  # apóstrofo escapado
        self.assertIn("completar_endereco", sql)
        self.assertEqual(len(conferir), 1)

    def test_ids_estaveis(self):
        a, _ = m.gerar(self.posicoes, dt.date(2026, 12, 7))
        b, _ = m.gerar(self.posicoes, dt.date(2026, 12, 7))
        self.assertEqual(a, b)

    def test_proxima_segunda(self):
        self.assertEqual(m.proxima_segunda(dt.date(2026, 12, 3)), dt.date(2026, 12, 7))
        self.assertEqual(m.proxima_segunda(dt.date(2026, 12, 7)), dt.date(2026, 12, 14))


if __name__ == "__main__":
    unittest.main()
