/**
 * Fotos do recado da equipe (bucket "atendimentos") e documentos da van (bucket "documentos"), 19/12.
 * Os dois buckets são privados: os arquivos abrem só por link temporário (ou guardados no celular da van).
 */
import { mensagemErro } from '../lib/erros'
import { supabase } from '../lib/supabase'

function banco() {
  if (!supabase) throw new Error('O sistema ainda não está ligado ao banco.')
  return supabase
}

/** Links temporários (1 hora) das fotos do recado, na mesma ordem dos caminhos. */
export async function linksFotosAtendimento(caminhos: string[]): Promise<string[]> {
  if (caminhos.length === 0) return []
  const r = await banco().storage.from('atendimentos').createSignedUrls(caminhos, 3600)
  if (r.error || !r.data) throw new Error('Não foi possível abrir as fotos.')
  return r.data.map((x) => x.signedUrl ?? '')
}

export type DocumentoVan = { id: string; van_id: string; nome: string; arquivo: string; tipo: string; created_at: string }

export const TIPOS_DOCUMENTO = ['application/pdf', 'image/jpeg', 'image/png', 'image/webp']
export const TAMANHO_MAX_DOCUMENTO = 10 * 1024 * 1024

/** Documentos de uma van (admin: qualquer van; van: o banco só devolve os da própria). */
export async function listarDocumentosVan(vanId?: string): Promise<DocumentoVan[]> {
  let q = banco().from('documento_van').select('id, van_id, nome, arquivo, tipo, created_at').order('nome')
  if (vanId) q = q.eq('van_id', vanId)
  const r = await q
  if (r.error) throw new Error(mensagemErro(r.error))
  return (r.data ?? []) as DocumentoVan[]
}

const EXTENSAO: Record<string, string> = { 'application/pdf': 'pdf', 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' }

/** Sobe o arquivo na pasta <empresa>/<van>/ e grava a linha; se a linha falhar, o arquivo sai de novo. */
export async function incluirDocumentoVan(empresaId: string, vanId: string, nome: string, arquivo: Blob): Promise<void> {
  const tipo = arquivo.type
  if (!TIPOS_DOCUMENTO.includes(tipo)) throw new Error('Envie um PDF ou uma foto (JPG, PNG).')
  if (arquivo.size > TAMANHO_MAX_DOCUMENTO) throw new Error('Arquivo maior que 10 MB. Envie um PDF menor ou uma foto.')
  const b = banco()
  const caminho = `${empresaId}/${vanId}/${crypto.randomUUID()}.${EXTENSAO[tipo]}`
  const up = await b.storage.from('documentos').upload(caminho, arquivo, { contentType: tipo })
  if (up.error) throw new Error('Não foi possível enviar o arquivo. Tente de novo.')
  const r = await b.from('documento_van').insert({ van_id: vanId, nome: nome.trim(), arquivo: caminho, tipo })
  if (r.error) {
    await b.storage.from('documentos').remove([caminho])
    throw new Error(mensagemErro(r.error))
  }
}

/** Apaga a linha e depois o arquivo (arquivo que não sair fica órfão, sem aparecer em lugar nenhum). */
export async function apagarDocumentoVan(d: Pick<DocumentoVan, 'id' | 'arquivo'>): Promise<void> {
  const b = banco()
  const r = await b.from('documento_van').delete().eq('id', d.id)
  if (r.error) throw new Error(mensagemErro(r.error))
  await b.storage.from('documentos').remove([d.arquivo])
}

/** Link temporário (1 hora) para o administrador abrir o documento. */
export async function linkDocumentoVan(caminho: string): Promise<string> {
  const r = await banco().storage.from('documentos').createSignedUrl(caminho, 3600)
  if (r.error || !r.data) throw new Error('Não foi possível abrir o documento.')
  return r.data.signedUrl
}

/** Baixa o arquivo (para o celular da van guardar e abrir sem sinal). */
export async function baixarDocumentoVan(caminho: string): Promise<Blob> {
  const r = await banco().storage.from('documentos').download(caminho)
  if (r.error || !r.data) throw new Error('Não foi possível baixar o documento.')
  return r.data
}
