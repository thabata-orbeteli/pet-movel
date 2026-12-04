// @vitest-environment node
import { describe, expect, it } from 'vitest'
import { abrirBackup } from './abrirBackup'
import { amostra } from './abrirBackup.amostra'

const b64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0))
const texto = (b: Uint8Array) => new TextDecoder().decode(b)

describe('abrir backup no navegador (mesmo formato do scripts/backup.py)', () => {
  it.each([
    ['ssh-keygen -m PKCS8 (PBKDF2-SHA256)', amostra.chaveSsh],
    ['OpenSSL/LibreSSL com PBKDF2-SHA1', amostra.chaveSha1],
    ['backup.py chaves', amostra.chavePython],
  ])('abre com a chave do %s', async (_, chave) => {
    expect(texto(await abrirBackup(b64(amostra.pmb), chave, 'senha-teste'))).toBe(amostra.conteudo)
  })

  it('abre a chave sem senha e o .zip baixado do GitHub', async () => {
    expect(texto(await abrirBackup(b64(amostra.zip), amostra.chaveSemSenha, ''))).toBe(amostra.conteudo)
  })

  it('erros em português', async () => {
    await expect(abrirBackup(b64(amostra.pmb), amostra.chaveSsh, 'errada')).rejects.toThrow('Senha errada')
    await expect(abrirBackup(b64(amostra.pmb), amostra.chaveSsh, '')).rejects.toThrow('Digite a senha da chave.')
    await expect(abrirBackup(new TextEncoder().encode('qualquer coisa'), amostra.chaveSsh, 'senha-teste'))
      .rejects.toThrow('não é um backup da Studio Pet Móvel')
    await expect(abrirBackup(b64(amostra.pmb), 'texto', 'x')).rejects.toThrow('não é a chave privada')
    const alterado = b64(amostra.pmb); alterado[alterado.length - 1] ^= 1
    await expect(abrirBackup(alterado, amostra.chaveSsh, 'senha-teste')).rejects.toThrow('não abre este backup')
  })
})
