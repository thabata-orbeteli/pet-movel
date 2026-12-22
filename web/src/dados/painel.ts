import { mensagemErro } from '../lib/erros'
import type { MetaMes } from '../lib/meta'
import { supabase } from '../lib/supabase'
import { chaveAvisar, chaveProblema, type AtendimentoSuporte, type Novidade } from '../lib/suporte'
import { listarContasAPagar, type ContaPagar } from './contasPagar'
import { listarAvisos, type AvisoBanco } from './planejamento'
import { carregarMeta } from './meta'
import { carregarPrevisaoProximoMes, type PrevisaoProximoMes } from './previsaoProximoMes'
import { carregarMetricasClientes, carregarRelatorios, type MetricasClientes, type Relatorios } from './relatorios'
import { carregarResumoDespesas } from './resumoDespesas'
import type { ResumoDespesasBanco } from '../lib/resumoDespesas'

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
  /** U113: todas as saídas do mês (o mesmo total de Relatórios › Resultados › Despesas do mês) */
  despesas?: ResumoDespesasBanco | null
  /** U113: quem cancelou ou faltou no mês */
  metricas?: MetricasClientes | null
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
  const [p, r, m, pr, c, pe, av, de, mc] = await Promise.allSettled([
    carregarPainelBanco(mes),
    carregarRelatorios(mes),
    carregarMeta(mes),
    carregarPrevisaoProximoMes(mes),
    listarContasAPagar(),
    carregarPendencias(),
    listarAvisos(),
    carregarResumoDespesas(mes),
    carregarMetricasClientes(mes),
  ])
  const val = <T,>(x: PromiseSettledResult<T>) => (x.status === 'fulfilled' ? x.value : null)
  const erros = [p, r, m, pr, c, pe, av, de, mc].flatMap((x) => (x.status === 'rejected' ? [String((x.reason as Error)?.message ?? x.reason)] : []))
  return {
    mes, painel: val(p), relatorios: val(r), meta: val(m), previsao: val(pr), contas: val(c), pendencias: val(pe), avisos: val(av), despesas: val(de), metricas: val(mc),
    erros: [...new Set(erros)],
  }
}

export type { Novidade } from '../lib/suporte'

/**
 * Thábata 19/12: a solicitação da van chega na hora, em qualquer tela do admin (o layout assina uma vez só).
 * Escuta avisos novos (zona azul, pedido da equipe, conflito...), o "Avisar o Carlos" e o "Problema" dos
 * atendimentos de hoje. Devolve a função que desassina. Sem banco configurado, não faz nada.
 */
export function assinarSuporte(hoje: string, aoChegar: (n: Novidade) => void): () => void {
  if (!supabase) return () => {}
  const s = supabase
  const canal = s
    .channel(`suporte-${hoje}`)
    .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'aviso' }, (p) => {
      const a = p.new as { id: string; tipo: string; texto: string; atendimento_id?: string | null }
      aoChegar({ chave: `aviso-${a.id}`, texto: a.texto, tipo: a.tipo, atendimentoId: a.atendimento_id ?? null })
    })
    .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'atendimento', filter: `data=eq.${hoje}` }, (p) => {
      const a = p.new as { id: string; alerta_em: string | null; alerta_motivo: string | null; recado_problema?: boolean; recado_equipe?: string | null; hora_finalizado?: string | null }
      const agora = Date.now()
      // só o que acabou de chegar (outra mudança no mesmo atendimento não repete o aviso antigo)
      if (a.alerta_em && agora - new Date(a.alerta_em).getTime() < 5 * 60 * 1000) {
        aoChegar({ chave: chaveAvisar(a.id, a.alerta_em), texto: `A van pediu para avisar: ${a.alerta_motivo ?? 'sem motivo escrito'}.`, tipo: 'avisar_carlos', atendimentoId: a.id })
      }
      if (a.recado_problema && a.hora_finalizado && agora - new Date(a.hora_finalizado).getTime() < 5 * 60 * 1000) {
        aoChegar({ chave: chaveProblema(a.id), texto: `Problema${a.recado_equipe ? `: ${a.recado_equipe}` : ' (a equipe não deixou recado)'}.`, tipo: 'problema', atendimentoId: a.id })
      }
    })
    .subscribe()
  return () => { void s.removeChannel(canal) }
}

/** Atendimentos de hoje (só os campos da conferida do suporte) e o limite de espera de Configurações › Empresa. */
export async function listarSuporteHoje(hoje: string): Promise<{ lista: AtendimentoSuporte[]; minutos: number }> {
  if (!supabase) return { lista: [], minutos: 10 }
  const [at, emp] = await Promise.all([
    supabase.from('atendimento')
      .select(`id, data, van_id, situacao, hora_no_local, hora_iniciado, hora_finalizado, hora_entregue, alerta_em, alerta_motivo, recado_equipe, recado_problema,
        van!atendimento_van_id_fkey(nome), cliente!atendimento_cliente_id_fkey(nome)`)
      .eq('data', hoje).neq('situacao', 'cancelado'),
    supabase.from('empresa').select('minutos_espera_alerta').limit(1).maybeSingle(),
  ])
  if (at.error) throw new Error(mensagemErro(at.error))
  type Linha = Omit<AtendimentoSuporte, 'van' | 'cliente'> & { van: { nome: string } | null; cliente: { nome: string } | null }
  const lista = ((at.data ?? []) as unknown as Linha[]).map((a) => ({ ...a, van: a.van?.nome ?? 'Van', cliente: a.cliente?.nome ?? 'cliente' }))
  return { lista, minutos: (emp.data as { minutos_espera_alerta: number } | null)?.minutos_espera_alerta ?? 10 }
}
