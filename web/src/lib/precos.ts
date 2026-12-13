export type Porte = 'P' | 'M' | 'G'
export const PORTES: Porte[] = ['P', 'M', 'G']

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

/** U57: preço próprio com valor novo marcado (mesma regra de preco_vigente no banco). */
export type PrecoComReajuste = { valor: number; valor_novo?: number | null; valor_novo_desde?: string | null }

/** Valor do preço próprio na data (AAAA-MM-DD): o novo a partir de valor_novo_desde. */
export function valorProprioNaData(p: PrecoComReajuste, data: string): number {
  return p.valor_novo_desde && p.valor_novo != null && data >= p.valor_novo_desde ? Number(p.valor_novo) : Number(p.valor)
}

/** Reajuste ainda por vir (data depois de hoje): ao editar, a tela pergunta qual valor muda. */
export function reajustePorVir(p: PrecoComReajuste, hoje: string): boolean {
  return !!p.valor_novo_desde && p.valor_novo != null && p.valor_novo_desde > hoje
}
