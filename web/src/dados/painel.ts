import { mensagemErro } from '../lib/erros'
import type { MetaMes } from '../lib/meta'
import { supabase } from '../lib/supabase'
import { listarContasAPagar, type ContaPagar } from './contasPagar'
import { listarAvisos, type AvisoBanco } from './planejamento'
import { carregarMeta } from './meta'
import { carregarPrevisaoProximoMes, type PrevisaoProximoMes } from './previsaoProximoMes'
import { carregarRelatorios, type Relatorios } from './relatorios'

/** O que só o painel calcula (130001): hoje por situação, bairros mais atendidos e dias da semana. */
export type PainelBanco = {
  mes: string
  hoje: {
    data: string
    agendados: number
    em_andamento: number
    finalizados: number
    cancelados: number
    vans: { van: string; total: number; finalizados: number }[]
  }
  regioes: { bairro: string; atendimentos: number; pets: number }[]
  semana: { dia_semana: number; atendimentos: number; pets: number }[]
}

/** O que o Carlos precisa resolver (Thábata 19/12): o banco calcula na hora. */
export type PendenciasBanco = {
  hoje: string
  /** dias que já passaram com atendimento sem finalizar ou serviço finalizado sem preço */
  dias_passados: { data: string; sem_finalizar: number; sem_preco: number }[]
  /** atendimentos marcados (agenda fixa) em dia em que a empresa não trabalha */
  dias_sem_trabalho: { data: string; motivo: string; atendimentos: number }[]
  /** "Avisar o Carlos" que a van mandou hoje */
  avisar_hoje: { id: string; van: string; cliente: string; motivo: string | null; hora: string }[]
  pedidos_encaixe: number
}

/** Tudo que o Painel do negócio mostra. Cada parte carrega sozinha: se uma falhar, as outras aparecem. */
export type Painel = {
  mes: string
  painel: PainelBanco | null
  relatorios: Relatorios | null
  meta: MetaMes | null
  previsao: PrevisaoProximoMes | null
  contas: ContaPagar[] | null
  pendencias: PendenciasBanco | null
  avisos: AvisoBanco[] | null
  erros: string[]
}

export async function carregarPainelBanco(mes: string): Promise<PainelBanco> {
  if (!supabase) throw new Error('O sistema ainda não está ligado ao banco.')
  const { data, error } = await supabase.rpc('painel_negocio', { p_mes: mes })
  if (error) throw new Error(mensagemErro(error))
  return data as PainelBanco
}

export async function carregarPendencias(): Promise<PendenciasBanco> {
  if (!supabase) throw new Error('O sistema ainda não está ligado ao banco.')
  const { data, error } = await supabase.rpc('pendencias_painel')
  if (error) throw new Error(mensagemErro(error))
  return data as PendenciasBanco
}

/**
 * Thábata 19/12: "Contas e previsão" é do mês escolhido (era do mês seguinte e aparecia "janeiro" em dezembro).
 * As pendências e os avisos não dependem do mês.
 */
export async function carregarPainel(mes: string): Promise<Painel> {
  const [p, r, m, pr, c, pe, av] = await Promise.allSettled([
    carregarPainelBanco(mes),
    carregarRelatorios(mes),
    carregarMeta(mes),
    carregarPrevisaoProximoMes(mes),
    listarContasAPagar(),
    carregarPendencias(),
    listarAvisos(),
  ])
  const val = <T,>(x: PromiseSettledResult<T>) => (x.status === 'fulfilled' ? x.value : null)
  const erros = [p, r, m, pr, c, pe, av].flatMap((x) => (x.status === 'rejected' ? [String((x.reason as Error)?.message ?? x.reason)] : []))
  return {
    mes, painel: val(p), relatorios: val(r), meta: val(m), previsao: val(pr), contas: val(c), pendencias: val(pe), avisos: val(av),
    erros: [...new Set(erros)],
  }
}

/** Novidade que chega enquanto o Painel está aberto (aviso novo no sino ou "Avisar o Carlos" da van). */
export type Novidade = { chave: string; texto: string; tipo: string }

/**
 * Thábata 19/12: com o Painel aberto, a solicitação da van chega na hora. Escuta avisos novos e o "Avisar o
 * Carlos" dos atendimentos de hoje. Devolve a função que desassina. Sem banco configurado, não faz nada.
 */
export function assinarPainel(hoje: string, aoChegar: (n: Novidade) => void): () => void {
  if (!supabase) return () => {}
  const s = supabase
  const vistos = new Set<string>()
  const canal = s
    .channel(`painel-${hoje}`)
    .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'aviso' }, (p) => {
      const a = p.new as { id: string; tipo: string; texto: string }
      aoChegar({ chave: `aviso-${a.id}`, texto: a.texto, tipo: a.tipo })
    })
    .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'atendimento', filter: `data=eq.${hoje}` }, (p) => {
      const a = p.new as { id: string; alerta_em: string | null; alerta_motivo: string | null }
      if (!a.alerta_em) return
      const chave = `alerta-${a.id}-${a.alerta_em}`
      if (vistos.has(chave)) return
      vistos.add(chave)
      // só o que acabou de chegar (outra mudança no mesmo atendimento não repete o aviso antigo)
      if (Date.now() - new Date(a.alerta_em).getTime() > 5 * 60 * 1000) return
      aoChegar({ chave, texto: `A van pediu para avisar: ${a.alerta_motivo ?? 'sem motivo escrito'}.`, tipo: 'avisar_carlos' })
    })
    .subscribe()
  return () => { void s.removeChannel(canal) }
}
