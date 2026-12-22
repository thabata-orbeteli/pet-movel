export type Porte = 'P' | 'M' | 'G' | 'GG'
export const PORTES: Porte[] = ['P', 'M', 'G', 'GG']

/** Tabela vigente numa data (AAAA-MM-DD): a de início mais recente até a data. */
export function tabelaVigente<T extends { vigencia_inicio: string }>(tabelas: T[], data: string): T | null {
  return (
    [...tabelas]
      .filter((t) => t.vigencia_inicio <= data)
      .sort((a, b) => b.vigencia_inicio.localeCompare(a.vigencia_inicio))[0] ?? null
  )
}

type Preco = { servico_id: string; especie_id: string; porte: Porte; valor: number }

/** Grade serviço → porte → valor, para uma espécie. */
export function montarGrade(precos: Preco[], especieId: string): Record<string, Partial<Record<Porte, number>>> {
  const grade: Record<string, Partial<Record<Porte, number>>> = {}
  for (const p of precos) {
    if (p.especie_id !== especieId) continue
    ;(grade[p.servico_id] ??= {})[p.porte] = Number(p.valor)
  }
  return grade
}

/** Prévia do reajuste: valor × (1 + %), arredondado em centavos (igual ao banco). */
export function reajustar(valor: number, percentual: number): number {
  return Math.round(valor * (1 + percentual / 100) * 100) / 100
}

/** Preço de raça vigente numa data, por raça e serviço. */
export function precoRacaVigente<T extends { raca_id: string; servico_id: string; vigencia_inicio: string }>(
  precos: T[], data: string,
): T[] {
  const melhor = new Map<string, T>()
  for (const p of precos) {
    if (p.vigencia_inicio > data) continue
    const k = `${p.raca_id}|${p.servico_id}`
    const atual = melhor.get(k)
    if (!atual || atual.vigencia_inicio < p.vigencia_inicio) melhor.set(k, p)
  }
  return [...melhor.values()]
}

export function formatarData(iso: string): string {
  const [a, m, d] = iso.split('-')
  return `${d}/${m}/${a}`
}

/** U59: preço próprio com valores a partir de datas (mesma regra de preco_vigente no banco). */
export type Vigencia = { id: string; valor: number; vigencia_inicio: string }
export type PrecoComVigencias = { valor: number; vigencias?: Vigencia[] | null }

/** Vigência que vale na data (AAAA-MM-DD): a mais recente com início até a data; null = vale o valor inicial. */
export function vigenciaNaData(p: PrecoComVigencias, data: string): Vigencia | null {
  return (p.vigencias ?? []).filter((v) => v.vigencia_inicio <= data)
    .reduce<Vigencia | null>((a, v) => (!a || v.vigencia_inicio > a.vigencia_inicio ? v : a), null)
}

/** Valor do preço próprio na data. */
export function valorProprioNaData(p: PrecoComVigencias, data: string): number {
  return Number(vigenciaNaData(p, data)?.valor ?? p.valor)
}

/** Valores marcados para depois de hoje, em ordem de data. */
export function vigenciasFuturas(p: PrecoComVigencias, hoje: string): Vigencia[] {
  return (p.vigencias ?? []).filter((v) => v.vigencia_inicio > hoje)
    .sort((a, b) => a.vigencia_inicio.localeCompare(b.vigencia_inicio))
}
