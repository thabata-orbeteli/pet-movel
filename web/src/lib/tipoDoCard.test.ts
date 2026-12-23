import { expect, test } from 'vitest'
import { COR_TIPO } from './coresCard'
import { tipoDoCard } from './planejamento'

const card = { frequencia: null, origem: 'manual' as const, doPedido: false, mensalSemDia: false, adiantou_semanal: false }

test('avulso é amarelo, também para o cliente mensal sem dia fixo (Tata 23/12)', () => {
  expect(tipoDoCard(card)).toBe('avulso')
  expect(tipoDoCard({ ...card, mensalSemDia: true })).toBe('avulso')
  expect(tipoDoCard({ ...card, mensalSemDia: true, doPedido: true })).toBe('pendencia')
  expect(COR_TIPO.avulso.fundo).toBe(COR_TIPO.pendencia.fundo)
})

test('mensal puxado das Pendências continua roxo e o adiantado continua laranja', () => {
  expect(tipoDoCard({ ...card, origem: 'encaixe', mensalSemDia: true })).toBe('mensal_sem_dia')
  expect(tipoDoCard({ ...card, adiantou_semanal: true })).toBe('adiantado')
})
