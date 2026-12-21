import { mensagemErro } from '../lib/erros'
import { lerLista } from '../lib/fila'
import { supabase } from '../lib/supabase'
import type { ListaDia } from '../lib/van'
import type { EntradaLembretes } from '../lib/lembretesVan'
import type { DadosCaixa } from './caixa'

type Caixa = EntradaLembretes['caixa']
type Atendimentos = NonNullable<EntradaLembretes['atendimentos']>

/**
 * O mínimo para os lembretes do topo (caixa de hoje e situação dos atendimentos), sem valores.
 * Sem sinal: usa o que as abas Caixa e Hoje guardaram no celular; sem nada guardado, devolve null (não cobra).
 */
export async function carregarCaixaEAtendimentos(vanId: string, data: string): Promise<{ caixa: Caixa; atendimentos: Atendimentos | null }> {
  try {
    if (!supabase) throw new Error('O sistema ainda não está ligado ao banco.')
    const [cx, at] = await Promise.all([
      supabase.from('caixa_van').select('fechado_em, equipe_conferiu_em').eq('van_id', vanId).eq('data', data).maybeSingle(),
      supabase.from('atendimento').select('id, ordem, situacao, hora_iniciado, hora_finalizado').eq('van_id', vanId).eq('data', data),
    ])
    if (cx.error) throw new Error(mensagemErro(cx.error))
    if (at.error) throw new Error(mensagemErro(at.error))
    return { caixa: (cx.data ?? null) as Caixa, atendimentos: (at.data ?? []) as Atendimentos }
  } catch {
    let caixa: Caixa = null
    let atendimentos: Atendimentos | null = null
    try {
      caixa = (await lerLista<DadosCaixa>(`caixa:${vanId}:${data}`))?.dados.caixa ?? null
      atendimentos = (await lerLista<ListaDia>(`lista:${vanId}:${data}`))?.dados.atendimentos ?? null
    } catch { /* sem IndexedDB */ }
    return { caixa, atendimentos }
  }
}
