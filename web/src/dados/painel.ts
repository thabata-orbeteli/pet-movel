import { mensagemErro } from '../lib/erros'
import type { MetaMes } from '../lib/meta'
import { somarMeses } from '../lib/fechamento'
import { supabase } from '../lib/supabase'
import { listarContasAPagar, type ContaPagar } from './contasPagar'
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

/** Tudo que o Painel do negócio mostra. Cada parte carrega sozinha: se uma falhar, as outras aparecem. */
export type Painel = {
  mes: string
  painel: PainelBanco | null
  relatorios: Relatorios | null
  meta: MetaMes | null
  previsao: PrevisaoProximoMes | null
  contas: ContaPagar[] | null
  erros: string[]
}

export async function carregarPainelBanco(mes: string): Promise<PainelBanco> {
  if (!supabase) throw new Error('O sistema ainda não está ligado ao banco.')
  const { data, error } = await supabase.rpc('painel_negocio', { p_mes: mes })
  if (error) throw new Error(mensagemErro(error))
  return data as PainelBanco
}

export async function carregarPainel(mes: string): Promise<Painel> {
  const [p, r, m, pr, c] = await Promise.allSettled([
    carregarPainelBanco(mes),
    carregarRelatorios(mes),
    carregarMeta(mes),
    carregarPrevisaoProximoMes(somarMeses(mes, 1)),
    listarContasAPagar(),
  ])
  const val = <T,>(x: PromiseSettledResult<T>) => (x.status === 'fulfilled' ? x.value : null)
  const erros = [p, r, m, pr, c].flatMap((x) => (x.status === 'rejected' ? [String((x.reason as Error)?.message ?? x.reason)] : []))
  return { mes, painel: val(p), relatorios: val(r), meta: val(m), previsao: val(pr), contas: val(c), erros: [...new Set(erros)] }
}
