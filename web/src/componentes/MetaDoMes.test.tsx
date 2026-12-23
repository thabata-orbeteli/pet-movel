import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import * as dados from '../dados/meta'
import { ritmoMeta, type MetaMes } from '../lib/meta'
import MetaDoMes from './MetaDoMes'

vi.mock('../dados/meta')

const dia = (data: string, faturado: number) => ({ data, util: true, feriado: null, faturado, meta: 100, diferenca: faturado - 100, vans: [{ van_id: 'v1', faturado, meta: 100, diferenca: faturado - 100 }] })
const m: MetaMes = {
  mes: '2026-12-01', dias_uteis: 10, vans_ativas: 1, custo_sugerido: 50, meses_base: 1, custo_digitado: null, custo_dia_util: 50,
  retirada_prevista: 500, meta_calculada: 1000, meta_digitada: null, meta: 1000, meta_dia: 100, meta_van: 100,
  vans: [{ van_id: 'v1', nome: 'Van 1' }],
  dias: [dia('2026-12-01', 150), dia('2026-12-02', 50), dia('2026-12-03', 40)],
  acumulado: { faturado: 240, dias_uteis_ate_hoje: 3, meta_ate_hoje: 300, dias_uteis_passados: 2, projecao: 1000, diferenca: -60 },
}
beforeEach(() => { vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-03T15:00:00Z') }) })
afterEach(() => { vi.useRealTimers() })

it('ritmo: hoje conta como dia que resta e o que entrou hoje não muda o "precisa por dia"', () => {
  expect(ritmoMeta(m, '2026-12-03')).toEqual({ falta: 760, diasRestantes: 8, precisaPorDia: 100, mediaPorDia: 100 })
  expect(ritmoMeta({ ...m, meta: null }, '2026-12-03')).toBeNull()
})
it('mostra primeiro quanto falta; o formulário só abre em "Ajustar a meta"', async () => {
  vi.mocked(dados).carregarMeta.mockResolvedValue(m)
  render(<MetaDoMes mes="2026-12-01" />)
  expect(await screen.findByText(/de R\$\s1\.000,00 · 24%/)).toBeInTheDocument()
  expect(screen.getByText('Falta faturar').parentElement).toHaveTextContent(/760,00.*8 dias úteis/)
  expect(screen.queryByRole('button', { name: 'Salvar meta' })).not.toBeInTheDocument()
  await userEvent.click(screen.getByRole('button', { name: 'Ajustar a meta' }))
  expect(screen.getByRole('button', { name: 'Salvar meta' })).toBeInTheDocument()
})
it('sem meta: o formulário já aparece', async () => {
  vi.mocked(dados).carregarMeta.mockResolvedValue({ ...m, meta: null, meta_calculada: null })
  render(<MetaDoMes mes="2026-12-01" />)
  expect(await screen.findByRole('button', { name: 'Salvar meta' })).toBeInTheDocument()
})
