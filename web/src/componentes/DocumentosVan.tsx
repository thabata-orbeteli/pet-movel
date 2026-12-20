import { useState, type FormEvent } from 'react'
import Botao from './Botao'
import { useCarregar } from './Carregavel'
import { lerEmpresaId } from '../dados/cadastros'
import * as docs from '../dados/documentosVan'

/**
 * Documentos de uma van (Cadastros → Vans), 19/12: PDF ou foto (ex.: CRLV) para a equipe mostrar numa abordagem.
 * Só o administrador sobe e apaga; a van vê os da própria van na aba "Documento" e guarda no celular.
 */
export default function DocumentosVan({ vanId, vanNome }: { vanId: string; vanNome: string }) {
  const { dados: lista, erro: erroCarga, recarregar } = useCarregar(() => docs.listarDocumentosVan(vanId), vanId)
  const [erro, setErro] = useState<string | null>(null)
  const [nome, setNome] = useState('')
  const [arquivo, setArquivo] = useState<File | null>(null)
  const [aberto, setAberto] = useState(false)
  const [gravando, setGravando] = useState(false)
  const [apagando, setApagando] = useState<string | null>(null)

  async function salvar(e: FormEvent) {
    e.preventDefault()
    if (!nome.trim()) return setErro('Dê um nome ao documento (ex.: CRLV 2026).')
    if (!arquivo) return setErro('Escolha o arquivo (PDF ou foto).')
    setErro(null)
    setGravando(true)
    try {
      const empresa = await lerEmpresaId()
      if (!empresa) throw new Error('Não foi possível identificar a empresa.')
      await docs.incluirDocumentoVan(empresa, vanId, nome, arquivo)
      setNome('')
      setArquivo(null)
      setAberto(false)
      recarregar()
    } catch (e) {
      setErro((e as Error).message)
    } finally {
      setGravando(false)
    }
  }

  async function abrir(caminho: string) {
    try { window.open(await docs.linkDocumentoVan(caminho), '_blank', 'noopener') } catch (e) { setErro((e as Error).message) }
  }

  async function apagar(d: docs.DocumentoVan) {
    setErro(null)
    try { await docs.apagarDocumentoVan(d); recarregar() } catch (e) { setErro((e as Error).message) } finally { setApagando(null) }
  }

  return (
    <div className="bg-fundo rounded-xl p-3 flex flex-col gap-2" aria-label={`Documentos da ${vanNome}`} role="region">
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-xl font-bold">Documentos da {vanNome}</h3>
        {!aberto && <Botao variante="secundario" onClick={() => setAberto(true)}>+ Documento</Botao>}
      </div>
      <p className="text-sm text-suave">A equipe vê estes arquivos na aba "Documento" do celular da van, mesmo sem sinal.</p>
      {aberto && (
        <form onSubmit={salvar} aria-label="Documento" className="grid gap-3 sm:grid-cols-2 items-end">
          <label className="flex flex-col gap-1 font-semibold">
            Nome
            <input className="campo" maxLength={80} placeholder="CRLV 2026" value={nome} onChange={(e) => setNome(e.target.value)} />
          </label>
          <label className="flex flex-col gap-1 font-semibold">
            Arquivo (PDF ou foto, até 10 MB)
            <input type="file" accept="application/pdf,image/jpeg,image/png,image/webp" className="min-h-11"
              onChange={(e) => setArquivo(e.target.files?.[0] ?? null)} />
          </label>
          <div className="flex gap-2">
            <Botao type="submit" disabled={gravando}>{gravando ? 'Enviando…' : 'Salvar documento'}</Botao>
            <Botao variante="secundario" onClick={() => { setAberto(false); setNome(''); setArquivo(null) }}>Cancelar</Botao>
          </div>
        </form>
      )}
      {(erro || erroCarga) && <p role="alert" className="text-erro">{erro ?? erroCarga}</p>}
      <ul className="divide-y divide-borda">
        {(lista ?? []).map((d) => (
          <li key={d.id} className="py-2 flex flex-wrap items-center justify-between gap-2">
            <span>
              <span className="font-semibold">{d.nome}</span>
              <span className="block text-sm text-suave">{d.tipo === 'application/pdf' ? 'PDF' : 'Foto'}</span>
            </span>
            <span className="flex flex-wrap gap-2">
              <Botao variante="discreto" className="min-w-24" onClick={() => abrir(d.arquivo)} aria-label={`Abrir ${d.nome}`}>Abrir</Botao>
              {apagando === d.id ? (
                <>
                  <Botao onClick={() => apagar(d)} aria-label={`Confirmar apagar ${d.nome}`}>Apagar mesmo</Botao>
                  <Botao variante="secundario" onClick={() => setApagando(null)}>Não</Botao>
                </>
              ) : (
                <Botao variante="discreto" className="min-w-24" onClick={() => setApagando(d.id)} aria-label={`Apagar ${d.nome}`}>Apagar</Botao>
              )}
            </span>
          </li>
        ))}
        {lista && lista.length === 0 && <li className="py-2 text-suave">Nenhum documento desta van.</li>}
      </ul>
    </div>
  )
}
