import { mensagemErro } from '../lib/erros'
import { supabase } from '../lib/supabase'

/** U111: itens prontos da aba Pedidos › Reposição da van, cadastrados pelo Carlos. */
export type ItemReposicao = { id: string; nome: string; ativo: boolean; ordem: number }

function banco() {
  if (!supabase) throw new Error('O sistema ainda não está ligado ao banco.')
  return supabase
}
function ok<T>(r: { data: T | null; error: { code?: string; message?: string } | null }): T {
  if (r.error) throw new Error(mensagemErro(r.error))
  return r.data as T
}

/** Carlos: todos, ativos primeiro. */
export async function listarItensReposicao(): Promise<ItemReposicao[]> {
  return ok<ItemReposicao[]>(await banco().from('pedido_reposicao_item').select('id, nome, ativo, ordem')
    .order('ativo', { ascending: false }).order('ordem').order('nome'))
}

export async function criarItemReposicao(nome: string): Promise<void> {
  const n = nome.trim()
  if (!n) throw new Error('Digite o nome do item.')
  ok(await banco().from('pedido_reposicao_item').insert({ nome: n.slice(0, 80) }))
}

export async function mudarItemReposicao(id: string, mudar: { nome?: string; ativo?: boolean }): Promise<void> {
  if (mudar.nome !== undefined && !mudar.nome.trim()) throw new Error('Digite o nome do item.')
  ok(await banco().from('pedido_reposicao_item').update({ ...mudar, ...(mudar.nome !== undefined ? { nome: mudar.nome.trim().slice(0, 80) } : {}) }).eq('id', id))
}

const CHAVE = 'itens-reposicao'

/** Van: só os ativos (o banco já filtra); guardados no celular para pedir sem sinal. */
export async function itensReposicaoVan(): Promise<string[]> {
  try {
    const l = ok<{ nome: string }[]>(await banco().from('pedido_reposicao_item').select('nome').order('ordem').order('nome'))
    const nomes = l.map((x) => x.nome)
    try { localStorage.setItem(CHAVE, JSON.stringify(nomes)) } catch { /* sem espaço: segue */ }
    return nomes
  } catch {
    try { return JSON.parse(localStorage.getItem(CHAVE) ?? '[]') as string[] } catch { return [] }
  }
}
