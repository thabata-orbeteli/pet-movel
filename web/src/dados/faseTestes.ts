import { supabase } from '../lib/supabase'
import { mensagemErro } from '../lib/erros'
import { lotesDeFotos, removerEmLotes, type ComFotos } from '../lib/fotosFaseTestes'

/** Fase de testes (U15): excluir cadastros e lançamentos enquanto empresa.modo_teste estiver ligado. */

function banco() {
  if (!supabase) throw new Error('O sistema ainda não está ligado ao banco.')
  return supabase
}
function ok<T>(r: { data: T | null; error: { code?: string; message?: string } | null }): T {
  if (r.error) throw new Error(mensagemErro(r.error))
  return r.data as T
}

export type TipoExcluivel = { tabela: string; rotulo: string; lancamento: boolean }
export type RegistroExcluivel = { id: string; descricao: string }
/** Por tipo de registro: quantos e, se o tipo tem foto, o bucket e os caminhos das fotos (U16). */
export type ItemPrevia = { tabela: string; rotulo: string; quantidade: number; bucket: string | null; fotos: string[] | null }

/** Se a empresa ainda está na fase de testes (a tela só aparece assim). */
export const lerModoTeste = async () => {
  const linhas = ok<{ modo_teste: boolean }[]>(await banco().from('empresa').select('modo_teste').limit(1))
  return linhas[0]?.modo_teste === true
}
export const listarTipos = async () => ok<TipoExcluivel[]>(await banco().rpc('modo_teste_tipos'))
export const listarRegistros = async (tabela: string) =>
  ok<RegistroExcluivel[]>(await banco().rpc('modo_teste_registros', { p_tabela: tabela }))
export const previaExclusao = async (tabela: string, id: string) =>
  ok<ItemPrevia[]>(await banco().rpc('previa_exclusao', { p_tabela: tabela, p_id: id }))
export const excluirRegistro = async (tabela: string, id: string) =>
  ok<ItemPrevia[]>(await banco().rpc('excluir_registro', { p_tabela: tabela, p_id: id }))
/** Apaga os lançamentos da empresa, menos os tipos em `manter` (tabelas de lançamento do menu). */
export const apagarLancamentos = async (confirmacao: string, manter: string[] = []) =>
  ok<ItemPrevia[]>(await banco().rpc('apagar_lancamentos', { p_confirmacao: confirmacao, p_manter: manter }))
/** Tira do Storage as fotos das linhas apagadas, 100 por chamada; nunca lança (a exclusão já valeu). */
export async function removerFotos(itens: ComFotos[]): Promise<{ removidas: number; falharam: number }> {
  return removerEmLotes(lotesDeFotos(itens), async (bucket, caminhos) => {
    const r = await banco().storage.from(bucket).remove(caminhos)
    if (r.error) throw new Error(r.error.message)
    return r.data?.length ?? 0
  })
}
export const encerrarFaseTestes = async (confirmacao: string) =>
  void ok(await banco().rpc('encerrar_modo_teste', { p_confirmacao: confirmacao }))
