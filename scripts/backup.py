#!/usr/bin/env python3
"""Backup diário do banco, cifrado antes de sair da máquina (T79; requisito Stack e LGPD; D-080).

O banco vira um .zip em memória com duas cópias do pg_dump (formato custom):
  - esquema.dump: esquemas public e priv inteiros (tabelas, funções, políticas e dados);
  - auth.dump: só os dados de auth.users e auth.identities (o projeto novo do Supabase já tem as tabelas).
As fotos dos cupons (Storage) não entram. O .zip nunca é gravado em claro: é cifrado com a chave PÚBLICA
(RSA-OAEP 4096 + AES-256-GCM) e só a chave PRIVADA, que fica com a Thábata, abre.

Uso:
  python3 scripts/backup.py chaves --privada chave_privada.pem --publica chave_publica.pem
  SUPABASE_DB_URL=... BACKUP_CHAVE_PUBLICA="$(cat chave_publica.pem)" python3 scripts/backup.py copiar --saida backup.pmb
  python3 scripts/backup.py decifrar --entrada backup.pmb --chave chave_privada.pem --saida backup.zip
"""
from __future__ import annotations

import argparse
import getpass
import io
import os
import struct
import subprocess
import sys
import zipfile
from typing import Callable

from cryptography.hazmat.primitives import hashes, serialization
from cryptography.hazmat.primitives.asymmetric import padding, rsa
from cryptography.hazmat.primitives.ciphers.aead import AESGCM

CABECALHO = b"PETMOVEL-BACKUP-1\n"
OAEP = padding.OAEP(mgf=padding.MGF1(algorithm=hashes.SHA256()), algorithm=hashes.SHA256(), label=None)


class ErroBackup(Exception):
    """Erro com mensagem em português para quem roda o script."""


# ---------------------------------------------------------------- cifra
def cifrar(dados: bytes, chave_publica_pem: bytes) -> bytes:
    try:
        chave = serialization.load_pem_public_key(chave_publica_pem)
    except ValueError as e:
        raise ErroBackup("A chave pública não é válida (esperado um arquivo PEM gerado pelo comando 'chaves').") from e
    if not isinstance(chave, rsa.RSAPublicKey):
        raise ErroBackup("A chave pública precisa ser RSA (gere com o comando 'chaves').")
    segredo = AESGCM.generate_key(bit_length=256)
    nonce = os.urandom(12)
    embrulho = chave.encrypt(segredo, OAEP)
    return CABECALHO + struct.pack(">H", len(embrulho)) + embrulho + nonce + AESGCM(segredo).encrypt(nonce, dados, CABECALHO)


def decifrar(cifrado: bytes, chave_privada_pem: bytes, senha: bytes | None = None) -> bytes:
    if not cifrado.startswith(CABECALHO):
        raise ErroBackup("Este arquivo não é um backup da Studio Pet Móvel.")
    try:
        chave = serialization.load_pem_private_key(chave_privada_pem, password=senha)
    except (ValueError, TypeError) as e:
        raise ErroBackup("Não deu para abrir a chave privada (arquivo errado ou senha errada).") from e
    p = len(CABECALHO)
    if len(cifrado) < p + 2 + 12 + 16:
        raise ErroBackup("O arquivo do backup está incompleto.")
    (n,) = struct.unpack(">H", cifrado[p:p + 2])
    embrulho = cifrado[p + 2:p + 2 + n]
    nonce = cifrado[p + 2 + n:p + 14 + n]
    try:
        segredo = chave.decrypt(embrulho, OAEP)
        return AESGCM(segredo).decrypt(nonce, cifrado[p + 14 + n:], CABECALHO)
    except Exception as e:  # chave errada ou arquivo alterado
        raise ErroBackup("Esta chave não abre este backup (ou o arquivo foi alterado).") from e


def gerar_chaves(senha: bytes | None = None) -> tuple[bytes, bytes]:
    chave = rsa.generate_private_key(public_exponent=65537, key_size=4096)
    cifra = serialization.BestAvailableEncryption(senha) if senha else serialization.NoEncryption()
    privada = chave.private_bytes(serialization.Encoding.PEM, serialization.PrivateFormat.PKCS8, cifra)
    publica = chave.public_key().public_bytes(serialization.Encoding.PEM, serialization.PublicFormat.SubjectPublicKeyInfo)
    return privada, publica


# ---------------------------------------------------------------- cópia do banco
Rodar = Callable[[list[str]], bytes]


def _sem_url(texto: str, url: str) -> str:
    """Tira do texto a URL e cada pedaço dela (senha, usuário, host), para o erro não vazar no log."""
    import re
    from urllib.parse import unquote
    pedacos = {url} | {unquote(x) for x in re.split(r"[:/@?&=]+", url) if len(x) >= 4}
    for p in sorted(pedacos, key=len, reverse=True):
        texto = texto.replace(p, "***")
    return texto


def _pg_dump(args: list[str]) -> bytes:
    r = subprocess.run(["pg_dump", *args], capture_output=True)
    if r.returncode != 0:
        url = args[args.index("--dbname") + 1] if "--dbname" in args else ""
        erro = _sem_url(r.stderr.decode("utf-8", "replace").strip(), url)[-500:]
        raise ErroBackup("O pg_dump falhou (confira o SUPABASE_DB_URL; senha só com letras e números): " + erro)
    return r.stdout


def empacotar(url: str, rodar: Rodar = _pg_dump) -> bytes:
    """As duas cópias do banco num .zip em memória (nada em claro no disco)."""
    # com os GRANT/REVOKE (sem eles o banco restaurado ficaria mais aberto); sem dono (os papéis do Supabase existem)
    base = ["--format=custom", "--no-owner", "--dbname", url]
    esquema = rodar([*base, "--schema=public", "--schema=priv"])
    auth = rodar([*base, "--data-only", "--table=auth.users", "--table=auth.identities"])
    saida = io.BytesIO()
    with zipfile.ZipFile(saida, "w", zipfile.ZIP_DEFLATED) as z:
        z.writestr("esquema.dump", esquema)
        z.writestr("auth.dump", auth)
        z.writestr("LEIA-ME.txt", "Backup da Studio Pet Móvel. Restauração: docs/publicacao.md, seção Backup.\n")
    return saida.getvalue()


def copiar(saida: str, ambiente: dict[str, str] | None = None, rodar: Rodar = _pg_dump) -> int:
    amb = os.environ if ambiente is None else ambiente
    url = amb.get("SUPABASE_DB_URL", "").strip()
    chave = amb.get("BACKUP_CHAVE_PUBLICA", "").strip()
    if not url:
        raise ErroBackup("Falta a variável SUPABASE_DB_URL (endereço do banco, nos segredos do GitHub).")
    if not chave:
        raise ErroBackup("Falta a variável BACKUP_CHAVE_PUBLICA (chave pública do backup, nos segredos do GitHub).")
    cifrado = cifrar(empacotar(url, rodar), chave.encode())
    with open(saida, "wb") as f:
        f.write(cifrado)
    return len(cifrado)


# ---------------------------------------------------------------- linha de comando
def main(argv: list[str] | None = None) -> int:
    p = argparse.ArgumentParser(description="Backup cifrado do banco da Studio Pet Móvel")
    sub = p.add_subparsers(dest="comando", required=True)
    c = sub.add_parser("chaves", help="gera o par de chaves (a privada fica só com a Thábata)")
    c.add_argument("--privada", required=True)
    c.add_argument("--publica", required=True)
    c.add_argument("--sem-senha", action="store_true", help="não protege a chave privada com senha")
    c = sub.add_parser("copiar", help="copia o banco e grava o arquivo cifrado")
    c.add_argument("--saida", required=True)
    c = sub.add_parser("decifrar", help="abre um backup com a chave privada (gera o .zip)")
    c.add_argument("--entrada", required=True)
    c.add_argument("--chave", required=True)
    c.add_argument("--saida", required=True)
    a = p.parse_args(argv)
    try:
        if a.comando == "chaves":
            senha = None
            if not a.sem_senha:
                senha = getpass.getpass("Senha para proteger a chave privada: ").encode()
                if not senha:
                    raise ErroBackup("Diga uma senha (ou use --sem-senha).")
                if getpass.getpass("Repita a senha: ").encode() != senha:
                    raise ErroBackup("As senhas não conferem; nada foi gerado.")
            privada, publica = gerar_chaves(senha)
            with open(a.privada, "wb") as f:
                f.write(privada)
            os.chmod(a.privada, 0o600)
            with open(a.publica, "wb") as f:
                f.write(publica)
            print(f"Chaves geradas. Guarde {a.privada} fora do computador do sistema; {a.publica} vai para o GitHub.")
        elif a.comando == "copiar":
            n = copiar(a.saida)
            print(f"Backup cifrado gravado em {a.saida} ({n} bytes).")
        else:
            with open(a.entrada, "rb") as f:
                cifrado = f.read()
            with open(a.chave, "rb") as f:
                pem = f.read()
            senha = None
            if b"ENCRYPTED" in pem:
                senha = getpass.getpass("Senha da chave privada: ").encode()
            aberto = decifrar(cifrado, pem, senha)
            with open(os.open(a.saida, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600), "wb") as f:
                f.write(aberto)
            print(f"Backup aberto em {a.saida}.")
    except ErroBackup as e:
        print(f"Erro: {e}", file=sys.stderr)
        return 2
    return 0


if __name__ == "__main__":
    sys.exit(main())
