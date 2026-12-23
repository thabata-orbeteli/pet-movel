import { useEffect, useState } from 'react'
import { baixarDocumentoVan, listarDocumentosVan, type DocumentoVan } from '../dados/documentosVan'
import { exigirRede } from '../lib/conexao'
import { guardarLista, lerLista } from '../lib/fila'
import { oResponsavel } from '../lib/empresa'

const BOTAO = 'min-h-11 px-4 inline-flex items-center justify-center rounded-lg font-bold no-underline'
const CHAVE_LISTA = 'documentos-van'
const chaveArquivo = (id: string) => `documento:${id}`

type Documento = DocumentoVan & { url: string | null }

/**
 * Busca a lista e os arquivos e guarda tudo no celular; sem sinal, usa o que estiver guardado.
 * O celular baixa cada arquivo uma vez só (o id muda quando o Carlos troca o documento).
 */
async function carregar(): Promise<{ docs: (DocumentoVan & { blob: Blob | null })[]; semSinal: boolean }> {
  let lista: DocumentoVan[]
  let semSinal = false
  try {
    exigirRede()
    lista = await listarDocumentosVan()
    try { await guardarLista(CHAVE_LISTA, lista) } catch { /* sem espaço: segue */ }
  } catch {
    semSinal = true
    lista = (await lerLista<DocumentoVan[]>(CHAVE_LISTA).catch(() => null))?.dados ?? []
  }
  const docs = await Promise.all(lista.map(async (d) => {
    let blob = (await lerLista<Blob>(chaveArquivo(d.id)).catch(() => null))?.dados ?? null
    if (!blob && !semSinal) {
      try {
        blob = await baixarDocumentoVan(d.arquivo)
        try { await guardarLista(chaveArquivo(d.id), blob) } catch { /* sem espaço: abre só com sinal */ }
      } catch { /* sem sinal agora: tenta na próxima vez */ }
    }
    return { ...d, blob }
  }))
  return { docs, semSinal }
}

/**
 * Aba "Documento" da van (Thábata 19/12): o documento do veículo (ex.: CRLV) para mostrar numa abordagem.
 * Foto abre direto na tela; PDF abre no leitor do celular. Funciona sem sinal depois de aberto uma vez com sinal.
 */
export default function VanDocumento() {
  const [docs, setDocs] = useState<Documento[] | null>(null)
  const [semSinal, setSemSinal] = useState(false)
  const [erro, setErro] = useState<string | null>(null)

  useEffect(() => {
    let vivo = true
    const urls: string[] = []
    carregar().then(
      (r) => {
        if (!vivo) return
        setSemSinal(r.semSinal)
        setDocs(r.docs.map((d) => {
          const url = d.blob && typeof URL.createObjectURL === 'function' ? URL.createObjectURL(d.blob) : null
          if (url) urls.push(url)
          return { ...d, url }
        }))
      },
      () => { if (vivo) setErro('Não foi possível abrir os documentos.') },
    )
    return () => { vivo = false; urls.forEach((u) => URL.revokeObjectURL?.(u)) }
  }, [])

  return (
    <main className="p-4 flex flex-col gap-3 max-w-xl w-full mx-auto">
      <h1 className="font-titulo font-bold text-2xl uppercase">Documento da van</h1>
      {semSinal && <p role="status" className="rounded-lg bg-aviso p-3 text-sm font-bold">Sem sinal · mostrando o que está guardado no celular</p>}
      {erro && <p role="alert" className="text-erro">{erro}</p>}
      {docs === null && !erro && <p>Abrindo…</p>}
      {docs && docs.length === 0 && <p>Nenhum documento cadastrado para esta van. Fale com {oResponsavel()}.</p>}
      {docs?.map((d) => (
        <section key={d.id} aria-label={d.nome} className="rounded-xl border border-borda bg-white p-3 flex flex-col gap-2">
          <h2 className="font-titulo font-bold text-xl">{d.nome}</h2>
          {!d.url ? (
            <p className="text-sm font-bold text-erro">Ainda não está guardado no celular. Abra esta aba com sinal.</p>
          ) : d.tipo === 'application/pdf' ? (
            <a className={`${BOTAO} min-h-14 text-lg bg-amarelo text-escuro`} href={d.url} target="_blank" rel="noopener">Abrir PDF</a>
          ) : (
            <a href={d.url} target="_blank" rel="noopener">
              <img src={d.url} alt={d.nome} className="w-full rounded-lg border border-borda" />
            </a>
          )}
        </section>
      ))}
    </main>
  )
}
