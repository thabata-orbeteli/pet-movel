/**
 * U102 (Tata 22/12): frequência da agenda fixa "a cada N semanas", sem letras A/B/C/D.
 * No banco: recorrencia.intervalo_semanas (1 a 8) + recorrencia.data_base (segunda-feira de uma semana em que cai).
 * Cai numa data se o dia da semana bate e (semana da data − semana da data-base) é múltiplo de N. Mensal não muda.
 */
import { DIAS_DA_SEMANA, SEMANAS_DO_MES, type FrequenciaFixa } from './encaixe'
import { somarDias } from './planejamento'

export type OpcaoFrequencia = 'semanal' | 'quinzenal' | 'semanas3' | 'semanas4' | 'mensal' | 'mensal_sem_dia'

/** Lista única de Frequência (prévia aprovada). `semDiaFixo` = inclui "Mensal, sem dia fixo" (só na ficha do cliente). */
export function opcoesFrequencia(semDiaFixo = true): { valor: OpcaoFrequencia; rotulo: string }[] {
  return [
    { valor: 'semanal', rotulo: 'Semanal' },
    { valor: 'quinzenal', rotulo: 'Quinzenal' },
    { valor: 'semanas3', rotulo: 'A cada 3 semanas' },
    { valor: 'semanas4', rotulo: 'A cada 4 semanas' },
    { valor: 'mensal', rotulo: 'Mensal, dia fixo' },
    ...(semDiaFixo ? [{ valor: 'mensal_sem_dia' as const, rotulo: 'Mensal, sem dia fixo' }] : []),
  ]
}

/** N da opção (semanal 1, quinzenal 2…); null = mensal. */
export function intervaloDaOpcao(o: OpcaoFrequencia | null): number | null {
  return o === 'semanal' ? 1 : o === 'quinzenal' ? 2 : o === 'semanas3' ? 3 : o === 'semanas4' ? 4 : null
}

/** Como o banco guarda a frequência de N semanas. */
export function frequenciaDoIntervalo(n: number): FrequenciaFixa {
  return n === 1 ? 'semanal' : n === 2 ? 'quinzenal' : 'semanas'
}

type Regra = { frequencia: FrequenciaFixa; intervalo_semanas?: number | null; data_base?: string | null; semana_do_mes: number | null }

/** A opção da lista para uma posição que já existe. */
export function opcaoDaPosicao(p: Regra): OpcaoFrequencia {
  if (p.frequencia === 'mensal') return 'mensal'
  const n = p.intervalo_semanas ?? (p.frequencia === 'quinzenal' ? 2 : 1)
  return n === 1 ? 'semanal' : n === 2 ? 'quinzenal' : n === 3 ? 'semanas3' : 'semanas4'
}

const utc = (d: string) => { const [a, m, dd] = d.split('-').map(Number); return Date.UTC(a, m - 1, dd) }
/** 1 = segunda … 7 = domingo */
export const diaDaSemana = (d: string) => ((new Date(utc(d)).getUTCDay() + 6) % 7) + 1
/** Segunda-feira da semana da data. */
export const segundaDaSemana = (d: string) => somarDias(d, 1 - diaDaSemana(d))

/** "Quinzenal", "A cada 3 semanas", "Mensal · 2ª semana do mês". */
export function nomeFrequencia(p: Regra): string {
  if (p.frequencia === 'mensal') {
    const s = SEMANAS_DO_MES.find((x) => x.valor === p.semana_do_mes)?.rotulo
    return s ? `Mensal · ${s.charAt(0).toLowerCase()}${s.slice(1)}` : 'Mensal'
  }
  const n = p.intervalo_semanas ?? (p.frequencia === 'quinzenal' ? 2 : 1)
  return n === 1 ? 'Semanal' : n === 2 ? 'Quinzenal' : `A cada ${n} semanas`
}

/** "Terça, de 2 em 2 semanas" / "Terça, toda semana". */
export function textoRegra(n: number, dia: number): string {
  const nome = DIAS_DA_SEMANA.find((d) => d.valor === dia)?.rotulo ?? ''
  return n === 1 ? `${nome}, toda semana` : `${nome}, de ${n} em ${n} semanas`
}

/** Mesma regra do banco (recorrencia_cai_em), sem o período de vigência. */
export function caiNaRegra(p: Regra & { dia_semana: number }, data: string): boolean {
  if (diaDaSemana(data) !== p.dia_semana) return false
  if (p.frequencia === 'mensal') {
    const dia = Number(data.slice(8, 10))
    if (p.semana_do_mes === -1) return somarDias(data, 7).slice(5, 7) !== data.slice(5, 7)
    return Math.floor((dia - 1) / 7) + 1 === p.semana_do_mes
  }
  const n = p.intervalo_semanas ?? (p.frequencia === 'quinzenal' ? 2 : 1)
  if (!p.data_base) return n === 1
  const semanas = Math.round((utc(segundaDaSemana(data)) - utc(p.data_base)) / (7 * 86_400_000))
  return ((semanas % n) + n) % n === 0
}

/** As próximas `qtd` datas da regra a partir de `desde` (inclusive). */
export function proximasDatas(p: Regra & { dia_semana: number }, desde: string, qtd = 5): string[] {
  const saida: string[] = []
  for (let d = desde, i = 0; saida.length < qtd && i < 400; d = somarDias(d, 1), i++) if (caiNaRegra(p, d)) saida.push(d)
  return saida
}

/** Regra de N semanas com o primeiro banho numa data. */
export const regraPelaData = (n: number, data: string) => ({
  frequencia: frequenciaDoIntervalo(n), intervalo_semanas: n, data_base: segundaDaSemana(data), dia_semana: diaDaSemana(data), semana_do_mes: null,
})

/** Filtro "Frequência" da lista de clientes (Tata 22/12): a mais frequente do cliente; ordem das opções. */
export const ORDEM_FREQUENCIA_CLIENTE = ['Semanal', 'Quinzenal', 'A cada 3 semanas', 'A cada 4 semanas', 'A cada 5 semanas', 'A cada 6 semanas',
  'A cada 7 semanas', 'A cada 8 semanas', 'Mensal, dia fixo', 'Mensal, sem dia fixo']

export function frequenciaDoCliente(posicoes: { frequencia: FrequenciaFixa; intervalo_semanas?: number | null }[], mensalSemDia: boolean): string | null {
  const ns = posicoes.filter((p) => p.frequencia !== 'mensal').map((p) => p.intervalo_semanas ?? (p.frequencia === 'quinzenal' ? 2 : 1))
  if (ns.length) {
    const n = Math.min(...ns)
    return n === 1 ? 'Semanal' : n === 2 ? 'Quinzenal' : `A cada ${n} semanas`
  }
  if (posicoes.length) return 'Mensal, dia fixo'
  return mensalSemDia ? 'Mensal, sem dia fixo' : null
}

/** Só as frequências que têm cliente (na ordem da lista), com quantos. */
export function opcoesFiltroFrequencia(frequencias: (string | null)[]): { valor: string; rotulo: string }[] {
  const conta = new Map<string, number>()
  for (const f of frequencias) if (f) conta.set(f, (conta.get(f) ?? 0) + 1)
  const pos = (f: string) => (ORDEM_FREQUENCIA_CLIENTE.indexOf(f) < 0 ? 99 : ORDEM_FREQUENCIA_CLIENTE.indexOf(f))
  return [...conta].sort((a, b) => pos(a[0]) - pos(b[0])).map(([f, n]) => ({ valor: f, rotulo: `${f} (${n})` }))
}
