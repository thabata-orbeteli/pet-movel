import { mensagemErro } from '../lib/erros'
import { exigirRede } from '../lib/conexao'
import { guardarLista, lerLista } from '../lib/fila'
import type { PontoDia } from '../lib/ponto'
import { supabase } from '../lib/supabase'

export type PessoaPonto = { id: string; nome: string; na_escala: boolean }
export type DadosPonto = {
  pessoas: PessoaPonto[]; hoje: Record<string, PontoDia>; /** hoje é meio expediente */ meio?: boolean; semSinal?: boolean
  /** Sem sinal e sem nada guardado de hoje: as pessoas vêm de outro dia e "na_escala" pode estar velho. */
  antigo?: boolean
}

/**
 * A aba Ponto só aparece quando alguém que recebe por hora está na escala desta van hoje (Thábata 04/12).
 * Sem saber a escala de hoje (sem sinal e nada guardado do dia), mostra, para não impedir a marcação.
 */
export function mostrarAbaPonto(d: DadosPonto | null, falhou: boolean): boolean {
  if (falhou) return true
  if (!d) return false
  if (d.antigo) return d.pessoas.length > 0
  return d.pessoas.some((p) => p.na_escala)
}

/**
 * Quem marca ponto nesta van e as marcações de hoje (só horas, nenhum valor).
 * Sem sinal: as pessoas guardadas (de qualquer dia) e as marcações guardadas de hoje.
 */
export async function carregarPonto(data: string): Promise<DadosPonto> {
  try {
    exigirRede()
    const d = await buscarPonto(data)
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
      if (pessoas) return { pessoas: pessoas.dados, hoje: {}, semSinal: true, antigo: true }
    } catch { /* sem IndexedDB */ }
    throw e
  }
}

async function buscarPonto(data: string): Promise<DadosPonto> {
  if (!supabase) throw new Error('O sistema ainda não está ligado ao banco.')
  const [p, h, m] = await Promise.all([
    supabase.rpc('prestadores_do_ponto'), supabase.rpc('ponto_de_hoje'),
    supabase.from('feriado').select('data').eq('data', data).eq('abrangencia', 'empresa').eq('meio_expediente', true),
  ])
  if (p.error) throw new Error(mensagemErro(p.error))
  if (h.error) throw new Error(mensagemErro(h.error))
  if (m.error) throw new Error(mensagemErro(m.error))
  const hoje: Record<string, PontoDia> = {}
  for (const r of (h.data ?? []) as (PontoDia & { prestador_id: string })[]) {
    hoje[r.prestador_id] = { entrada: r.entrada, saida_almoco: r.saida_almoco, volta_almoco: r.volta_almoco, saida: r.saida }
  }
  return { pessoas: (p.data ?? []) as PessoaPonto[], hoje, meio: (m.data ?? []).length > 0 }
}
