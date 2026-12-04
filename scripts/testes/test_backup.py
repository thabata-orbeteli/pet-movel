"""Testes do scripts/backup.py (T79). Rodar: python3 -m unittest discover scripts/testes"""
import io
import sys
import tempfile
import unittest
import zipfile
from pathlib import Path

import yaml

RAIZ = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(RAIZ))

import backup  # noqa: E402

PRIVADA, PUBLICA = backup.gerar_chaves()


class Cifra(unittest.TestCase):
    def test_cifrar_e_decifrar_devolve_o_mesmo_arquivo(self):
        dados = "Ação; \"aspas\"\nÁgua".encode() * 1000
        cifrado = backup.cifrar(dados, PUBLICA)
        self.assertTrue(cifrado.startswith(backup.CABECALHO))
        self.assertNotIn(b"aspas", cifrado)
        self.assertEqual(backup.decifrar(cifrado, PRIVADA), dados)

    def test_outra_chave_nao_abre(self):
        outra, _ = backup.gerar_chaves()
        with self.assertRaisesRegex(backup.ErroBackup, "não abre este backup"):
            backup.decifrar(backup.cifrar(b"x", PUBLICA), outra)

    def test_arquivo_alterado_nao_abre(self):
        c = bytearray(backup.cifrar(b"dados", PUBLICA))
        c[-1] ^= 1
        with self.assertRaisesRegex(backup.ErroBackup, "alterado"):
            backup.decifrar(bytes(c), PRIVADA)

    def test_chave_privada_com_senha(self):
        priv, pub = backup.gerar_chaves(b"segredo")
        c = backup.cifrar(b"ok", pub)
        self.assertEqual(backup.decifrar(c, priv, b"segredo"), b"ok")
        with self.assertRaisesRegex(backup.ErroBackup, "senha errada"):
            backup.decifrar(c, priv, b"errada")


class Seguranca(unittest.TestCase):
    def test_arquivo_incompleto(self):
        with self.assertRaisesRegex(backup.ErroBackup, "incompleto"):
            backup.decifrar(backup.CABECALHO + b"\x00", PRIVADA)

    def test_erro_do_pg_dump_sem_senha_nem_host(self):
        url = "postgresql://postgres.abc123:Forte1@x@aws-0-sa.pooler.supabase.com:5432/postgres"
        t = backup._sem_url('could not translate host name "Forte1@x@aws-0-sa.pooler.supabase.com"', url)
        self.assertNotIn("Forte1", t)
        self.assertNotIn("pooler.supabase.com", t)

    def test_mantem_os_grants(self):
        args = []
        backup.empacotar("postgresql://x", lambda a: args.append(a) or b"")
        self.assertNotIn("--no-privileges", args[0])
        self.assertIn("--no-owner", args[0])


class Copiar(unittest.TestCase):
    def test_sem_chave_falha_em_portugues(self):
        with self.assertRaisesRegex(backup.ErroBackup, "Falta a variável BACKUP_CHAVE_PUBLICA"):
            backup.copiar("x.pmb", {"SUPABASE_DB_URL": "postgresql://x"}, rodar=lambda a: b"")
        with self.assertRaisesRegex(backup.ErroBackup, "Falta a variável SUPABASE_DB_URL"):
            backup.copiar("x.pmb", {"BACKUP_CHAVE_PUBLICA": PUBLICA.decode()}, rodar=lambda a: b"")

    def test_main_sem_segredos_devolve_erro_sem_traceback(self):
        import os
        antes = {k: os.environ.pop(k, None) for k in ("SUPABASE_DB_URL", "BACKUP_CHAVE_PUBLICA")}
        try:
            with tempfile.TemporaryDirectory() as d:
                self.assertEqual(backup.main(["copiar", "--saida", f"{d}/b.pmb"]), 2)
        finally:
            for k, v in antes.items():
                if v is not None:
                    os.environ[k] = v

    def test_copia_cifrada_sem_dado_em_claro_e_sem_storage(self):
        chamadas = []

        def falso(args):
            chamadas.append(args)
            return b"DADO-DE-CLIENTE " + (b"esquema" if "--schema=public" in args else b"auth")

        with tempfile.TemporaryDirectory() as d:
            n = backup.copiar(f"{d}/b.pmb", {"SUPABASE_DB_URL": "postgresql://u:p@h/db", "BACKUP_CHAVE_PUBLICA": PUBLICA.decode()}, falso)
            cifrado = Path(f"{d}/b.pmb").read_bytes()
        self.assertEqual(n, len(cifrado))
        self.assertNotIn(b"DADO-DE-CLIENTE", cifrado)
        z = zipfile.ZipFile(io.BytesIO(backup.decifrar(cifrado, PRIVADA)))
        self.assertEqual(sorted(z.namelist()), ["LEIA-ME.txt", "auth.dump", "esquema.dump"])
        self.assertEqual(z.read("esquema.dump"), b"DADO-DE-CLIENTE esquema")
        todos = " ".join(" ".join(c) for c in chamadas)
        self.assertNotIn("storage", todos)
        self.assertIn("--data-only", chamadas[1])


class Workflow(unittest.TestCase):
    def test_workflow_valido(self):
        w = yaml.safe_load((RAIZ.parent / ".github/workflows/backup.yml").read_text())
        gatilhos = w[True]  # "on" vira True no YAML 1.1
        self.assertIn("schedule", gatilhos)
        self.assertIn("workflow_dispatch", gatilhos)
        passos = w["jobs"]["backup"]["steps"]
        envio = [p for p in passos if p.get("uses", "").startswith("actions/upload-artifact")][0]
        self.assertEqual(envio["with"]["retention-days"], 90)  # D-112
        self.assertEqual(envio["with"]["path"], "backup-*.pmb")
        self.assertEqual(w["jobs"]["backup"]["env"]["SUPABASE_DB_URL"], "${{ secrets.SUPABASE_DB_URL }}")


if __name__ == "__main__":
    unittest.main()
