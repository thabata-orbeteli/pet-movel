// Ajudas da tela Agenda e de Pendências (Melhorias da Thábata, 17/12): busca rápida e arrastar entre vans.
import { normalizar } from './formatos'

/**
 * A busca rápida acha o texto em algum dos campos? Sem acento e sem maiúscula; cada palavra digitada
 * precisa aparecer em algum campo ("renata thor" acha a Renata do Thor). Busca vazia acha tudo.
 */
export function buscaConfere(busca: string, campos: readonly (string | null | undefined)[]): boolean {
  const palavras = normalizar(busca).split(/\s+/).filter(Boolean)
  if (palavras.length === 0) return true
  const texto = normalizar(campos.filter(Boolean).join(' '))
  return palavras.every((p) => texto.includes(p))
}

/** Texto digitado vira um pedaço seguro de `ilike` (tira os curingas do Postgres e os separadores do PostgREST). */
export function trechoBusca(busca: string): string {
  return busca.replace(/[%_*,()\\]/g, ' ').replace(/\s+/g, ' ').trim()
}

/**
 * Arrastar entre vans (Thábata 17/12: "da pra jogar da 2 para 3?"): vale o que está embaixo do ponteiro e,
 * entre eles, um card vence a lista da van (o card diz a posição). Sem ponteiro (teclado), quem decide é o
 * cálculo de sempre (`reserva`).
 */
export function preferirSobPonteiro<T extends { id: string | number }>(sob: T[], reserva: () => T[]): T[] {
  if (sob.length === 0) return reserva()
  const cards = sob.filter((c) => !String(c.id).startsWith('van:'))
  return cards.length ? cards : sob
}

/** "2026-12-23" → "qua., 23/12" (lista dos próximos dias da busca). */
export function diaCurto(iso: string): string {
  return new Date(`${iso}T12:00:00`).toLocaleDateString('pt-BR', { weekday: 'short', day: '2-digit', month: '2-digit' })
}
