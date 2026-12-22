import { somarDias, validarJanela } from './planejamento'

export type TipoEncaixe = 'unica' | 'fixo'
export type FrequenciaFixa = 'semanal' | 'quinzenal' | 'mensal'
export type Quinzena = 'AC' | 'BD'

export const FREQUENCIAS: { valor: FrequenciaFixa; rotulo: string }[] = [
  { valor: 'semanal', rotulo: 'Semanal' },
  { valor: 'quinzenal', rotulo: 'Quinzenal' },
  { valor: 'mensal', rotulo: 'Mensal' },
]
export const QUINZENAS: { valor: Quinzena; rotulo: string }[] = [
  { valor: 'AC', rotulo: 'Semanas A e C' },
  { valor: 'BD', rotulo: 'Semanas B e D' },
]
export const SEMANAS_DO_MES: { valor: number; rotulo: string }[] = [
  { valor: 1, rotulo: '1ª semana do mês' },
  { valor: 2, rotulo: '2ª semana do mês' },
  { valor: 3, rotulo: '3ª semana do mês' },
  { valor: 4, rotulo: '4ª semana do mês' },
  { valor: -1, rotulo: 'Última semana do mês' },
]
export const DIAS_DA_SEMANA: { valor: number; rotulo: string }[] = [
  { valor: 1, rotulo: 'Segunda' },
  { valor: 2, rotulo: 'Terça' },
  { valor: 3, rotulo: 'Quarta' },
  { valor: 4, rotulo: 'Quinta' },
  { valor: 5, rotulo: 'Sexta' },
  { valor: 6, rotulo: 'Sábado' },
]

export type EntradaEncaixe = {
  tipo: TipoEncaixe
  /** Só uma vez: o dia do atendimento. Fixo: a data de início. */
  data: string
  vanId: string | null
  itens: { pet: string | null; servico: string | null }[]
  janelaInicio: string | null
  janelaFim: string | null
  frequencia: FrequenciaFixa | null
  quinzena: Quinzena | null
  semanaDoMes: number | null
  diaSemana: number | null
  posicao: number | null
}

/** Valida o formulário de encaixe. Devolve a mensagem em português, ou null se está tudo certo. */
export function validarEncaixe(e: EntradaEncaixe, hoje: string): string | null {
  if (!e.data) return e.tipo === 'fixo' ? 'Escolha a data de início.' : 'Escolha o dia.'
  if (e.data < hoje) return e.tipo === 'fixo' ? 'A data de início não pode ser no passado.' : 'O dia não pode ser no passado.'
  // U105: a posição da agenda fixa não tem van (o dia nasce na última van do cliente)
  if (!e.vanId && e.tipo !== 'fixo') return 'Escolha a van.'
  const preenchidos = e.itens.filter((i) => i.pet || i.servico)
  if (!preenchidos.length) return 'Escolha pelo menos um pet e um serviço.'
  if (preenchidos.some((i) => !i.pet || !i.servico)) return 'Escolha o pet e o serviço de cada linha.'
  const janela = validarJanela(e.janelaInicio, e.janelaFim)
  if (janela) return janela
  if (e.tipo === 'fixo') {
    if (!e.frequencia) return 'Escolha a frequência.'
    if (e.frequencia === 'quinzenal' && !e.quinzena) return 'Escolha a quinzena: semanas A e C, ou B e D.'
    if (e.frequencia === 'mensal' && e.semanaDoMes == null) return 'Escolha a semana do mês.'
    if (e.diaSemana == null || e.diaSemana < 1 || e.diaSemana > 6) return 'Escolha o dia da semana, de segunda a sábado.'
    if (e.posicao != null && (!Number.isInteger(e.posicao) || e.posicao < 1)) return 'A posição na lista precisa ser um número inteiro a partir de 1.'
  }
  return null
}

/** Quantos dias o pedido espera (0 = anotado hoje). Nunca negativo. */
export function diasEsperando(dataPedido: string, hoje: string): number {
  const [a, m, d] = dataPedido.split('-').map(Number)
  const [a2, m2, d2] = hoje.split('-').map(Number)
  const dias = Math.round((Date.UTC(a2, m2 - 1, d2) - Date.UTC(a, m - 1, d)) / 86_400_000)
  return Math.max(0, dias)
}

/** "esperando desde hoje", "esperando há 1 dia", "esperando há 6 dias". */
export function rotuloEspera(dataPedido: string, hoje: string): string {
  const n = diasEsperando(dataPedido, hoje)
  if (n === 0) return 'anotado hoje'
  return `esperando há ${n} ${n === 1 ? 'dia' : 'dias'}`
}

/** Pedido que espera mais de 5 dias merece atenção. */
export const esperaLonga = (dataPedido: string, hoje: string) => diasEsperando(dataPedido, hoje) > 5

/** Primeira data (a partir de `desde`) que cai no dia da semana (1 = segunda … 6 = sábado). */
export function proximoDiaDaSemana(desde: string, diaSemana: number): string {
  const [a, m, d] = desde.split('-').map(Number)
  const atual = new Date(Date.UTC(a, m - 1, d)).getUTCDay() || 7
  return somarDias(desde, (diaSemana - atual + 7) % 7)
}
