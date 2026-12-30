import type { Acerto, SocioAcerto } from '../lib/acerto'
import { mensagemErro } from '../lib/erros'
import { supabase } from '../lib/supabase'

function banco() {
  if (!supabase) throw new Error('O sistema ainda não está ligado ao banco.')
  return supabase
}

export async function listarSociosAcerto(): Promise<SocioAcerto[]> {
  const { data, error } = await banco().from('socio').select('id, nome, ativo').order('nome')
  if (error) throw new Error(mensagemErro(error))
  return data as SocioAcerto[]
}

/** Marca a despesa (com as outras parcelas e, se for conta fixa, as próximas). Nulo = volta ao normal. */
export async function definirAcerto(lancamentoId: string, acerto: Acerto | null, socioId: string | null): Promise<void> {
  const { error } = await banco().rpc('definir_acerto', { p_lancamento: lancamentoId, p_acerto: acerto, p_socio: socioId })
  if (error) throw new Error(mensagemErro(error))
}
