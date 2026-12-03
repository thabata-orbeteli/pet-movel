import { mensagemErro } from '../lib/erros'
import { guardarLista, lerLista } from '../lib/fila'
import type { PontoDia } from '../lib/ponto'
import { supabase } from '../lib/supabase'

export type PessoaPonto = { id: string; nome: string; na_escala: boolean }
export type DadosPonto = { pessoas: PessoaPonto[]; hoje: Record<string, PontoDia>; semSinal?: boolean }

/**
 * Quem marca ponto nesta van e as marcações de hoje (só horas, nenhum valor).
 * Sem sinal: as pessoas guardadas (de qualquer dia) e as marcações guardadas de hoje.
 */
export async function carregarPonto(data: string): Promise<DadosPonto> {
  try {
    const d = await buscarPonto()
    try {
      await guardarLista(`ponto:${data}`, d)
      await guardarLista('ponto:pessoas', d.pessoas)
    } catch { /* sem espaço */ }
    return d
  } catch (e) {
    try {
      const doDia = await lerLista<DadosPonto>(`ponto:${data}`)
      if (doDia) return { ...doDia.dados, semSinal: true }
      const pessoas = await lerLista<PessoaPonto[]>('ponto:pessoas')
      if (pessoas) return { pessoas: pessoas.dados, hoje: {}, semSinal: true }
    } catch { /* sem IndexedDB */ }
    throw e
  }
}

async function buscarPonto(): Promise<DadosPonto> {
  if (!supabase) throw new Error('O sistema ainda não está ligado ao banco.')
  const [p, h] = await Promise.all([supabase.rpc('prestadores_do_ponto'), supabase.rpc('ponto_de_hoje')])
  if (p.error) throw new Error(mensagemErro(p.error))
  if (h.error) throw new Error(mensagemErro(h.error))
  const hoje: Record<string, PontoDia> = {}
  for (const r of (h.data ?? []) as (PontoDia & { prestador_id: string })[]) {
    hoje[r.prestador_id] = { entrada: r.entrada, saida_almoco: r.saida_almoco, volta_almoco: r.volta_almoco, saida: r.saida }
  }
  return { pessoas: (p.data ?? []) as PessoaPonto[], hoje }
}
