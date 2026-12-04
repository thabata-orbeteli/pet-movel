import { supabase } from '../lib/supabase'
import { mensagemErro } from '../lib/erros'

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
export type ItemPrevia = { tabela: string; rotulo: string; quantidade: number }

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
export const apagarLancamentos = async (confirmacao: string) =>
  ok<number>(await banco().rpc('apagar_lancamentos', { p_confirmacao: confirmacao }))
export const encerrarFaseTestes = async (confirmacao: string) =>
  void ok(await banco().rpc('encerrar_modo_teste', { p_confirmacao: confirmacao }))
