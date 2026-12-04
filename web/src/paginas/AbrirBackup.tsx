import { useState, type FormEvent } from 'react'
import { abrirBackup, ErroAbrir } from '../lib/abrirBackup'

/**
 * Abrir um backup (página sem login, em /abrir-backup): tudo acontece neste navegador; o backup, a chave e a senha
 * não vão para a internet. Devolve o backup.zip para restaurar (docs/publicacao.md, passo 10).
 */
export default function AbrirBackup() {
  const [arquivo, setArquivo] = useState<File | null>(null)
  const [chave, setChave] = useState<File | null>(null)
  const [senha, setSenha] = useState('')
  const [erro, setErro] = useState<string | null>(null)
  const [pronto, setPronto] = useState<{ url: string; nome: string; tamanho: number } | null>(null)
  const [abrindo, setAbrindo] = useState(false)

  async function enviar(e: FormEvent) {
    e.preventDefault()
    if (!arquivo) { setErro('Escolha o arquivo do backup.'); return }
    if (!chave) { setErro('Escolha a chave privada (chave_privada.pem).'); return }
    setErro(null); setPronto(null); setAbrindo(true)
    try {
      const dados = await abrirBackup(new Uint8Array(await arquivo.arrayBuffer()), await chave.text(), senha)
      const nome = (arquivo.name.match(/backup-\d{4}-\d{2}-\d{2}/)?.[0] ?? 'backup') + '.zip'
      setPronto({ url: URL.createObjectURL(new Blob([dados], { type: 'application/zip' })), nome, tamanho: dados.length })
    } catch (x) {
      setErro(x instanceof ErroAbrir ? x.message : 'Não deu para abrir. Confira o arquivo, a chave e a senha.')
    } finally {
      setAbrindo(false)
    }
  }

  return (
    <main className="min-h-dvh bg-escuro flex items-center justify-center p-4">
      <form onSubmit={enviar} className="w-full max-w-md bg-white rounded-2xl p-6 flex flex-col gap-4 text-escuro">
        <h1 className="text-3xl font-bold uppercase tracking-wide text-center">Abrir backup</h1>
        <p className="text-sm text-suave">
          Tudo acontece neste computador: o backup, a chave e a senha não vão para a internet.
        </p>
        <label className="flex flex-col gap-1 font-semibold">
          Arquivo do backup (.pmb ou o .zip baixado do GitHub)
          <input type="file" accept=".pmb,.zip" className="min-h-11" onChange={(e) => setArquivo(e.target.files?.[0] ?? null)} />
        </label>
        <label className="flex flex-col gap-1 font-semibold">
          Chave privada (chave_privada.pem)
          <input type="file" accept=".pem" className="min-h-11" onChange={(e) => setChave(e.target.files?.[0] ?? null)} />
        </label>
        <label className="flex flex-col gap-1 font-semibold">
          Senha da chave
          <input type="password" className="campo" autoComplete="off" value={senha} onChange={(e) => setSenha(e.target.value)} />
        </label>
        {erro && <p role="alert" className="text-erro font-semibold">{erro}</p>}
        <button type="submit" className="botao-principal" disabled={abrindo}>{abrindo ? 'Abrindo…' : 'Abrir'}</button>
        {pronto && (
          <div role="status" className="rounded-xl bg-[#e9f4ee] p-3 text-[#165d3a] flex flex-col gap-2">
            <p className="font-semibold">Abriu! O backup está certo ({Math.round(pronto.tamanho / 1024)} KB).</p>
            <a href={pronto.url} download={pronto.nome} className="botao-principal text-center no-underline">Baixar {pronto.nome}</a>
            <p className="text-sm">Ele tem dados de clientes: apague o arquivo depois de usar.</p>
          </div>
        )}
      </form>
    </main>
  )
}
