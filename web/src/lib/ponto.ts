/** Ponto no celular da van: marcações de hoje (banco + fila) e conta das horas, igual ao banco. */

export type TipoPonto = 'entrada' | 'saida_almoco' | 'volta_almoco' | 'saida'
export const ORDEM_PONTO: TipoPonto[] = ['entrada', 'saida_almoco', 'volta_almoco', 'saida']
export const NOME_PONTO: Record<TipoPonto, string> = {
  entrada: 'Entrada', saida_almoco: 'Saí para o almoço', volta_almoco: 'Voltei do almoço', saida: 'Saída',
}

/** `meio`: dia de meio expediente da empresa (almoço não marcado não desconta). */
export type PontoDia = Record<TipoPonto, string | null> & { meio?: boolean }

/** Junta o que o banco tem com o que está na fila (a hora do banco nunca é trocada). */
export function juntarPendentes(banco: PontoDia | null, pendentes: { args: Record<string, unknown> }[], prestadorId: string): PontoDia {
  const r: PontoDia = { entrada: null, saida_almoco: null, volta_almoco: null, saida: null, ...(banco ?? {}) }
  for (const p of pendentes) {
    if (p.args.p_prestador !== prestadorId) continue
    const t = p.args.p_tipo as TipoPonto
    if (ORDEM_PONTO.includes(t) && !r[t]) r[t] = String(p.args.p_hora_celular)
  }
  return r
}

/**
 * Minutos trabalhados: da entrada à saída (ou até `agora`, se ainda não saiu), menos o almoço marcado;
 * almoço não marcado desconta 30 minutos (só depois que o dia termina, como no banco) e, no meio expediente, nada.
 */
export function minutosTrabalhados(p: PontoDia, agora: number): { minutos: number | null; almoco: number | null; ateAgora: boolean } {
  if (!p.entrada) return { minutos: null, almoco: null, ateAgora: false }
  const fim = p.saida ? new Date(p.saida).getTime() : agora
  const ini = new Date(p.entrada).getTime()
  const almocoMarcado = p.saida_almoco && p.volta_almoco
    ? Math.round((new Date(p.volta_almoco).getTime() - new Date(p.saida_almoco).getTime()) / 60_000) : null
  // ainda no almoço: conta até a saída para o almoço
  const fimEfetivo = !p.saida && p.saida_almoco && !p.volta_almoco ? new Date(p.saida_almoco).getTime() : fim
  let min = Math.floor((fimEfetivo - ini) / 60_000) - (almocoMarcado ?? 0)
  // Thábata 23/12: meia hora desde 20/12/2026; antes, 1 hora (semanas já pagas)
  if (p.saida && almocoMarcado === null) {
    const semAlmoco = p.meio && !p.saida_almoco && !p.volta_almoco
    min -= ini < Date.parse('2026-12-20T00:00:00-03:00') ? 60 : semAlmoco ? 0 : 30
  }
  return { minutos: Math.max(0, min), almoco: almocoMarcado, ateAgora: !p.saida }
}

export function formatarDuracao(min: number): string {
  const h = Math.floor(min / 60)
  const m = min % 60
  return h ? `${h}h ${String(m).padStart(2, '0')}min` : `${m}min`
}

/** Próxima marcação esperada (a tela destaca esse botão). */
export function proximaMarcacao(p: PontoDia): TipoPonto | null {
  return marcacoesDoDia(p).find((t) => !p[t]) ?? null
}

/** Botões do dia. Meio expediente: só entrada e saída (Thábata 23/12); almoço que já tenha sido marcado continua à vista. */
export function marcacoesDoDia(p: PontoDia): TipoPonto[] {
  return p.meio && !p.saida_almoco && !p.volta_almoco ? ['entrada', 'saida'] : ORDEM_PONTO
}
