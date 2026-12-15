import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { describe, expect, it, vi } from 'vitest'
import * as dados from '../dados/meta'
import type { MetaMes } from '../lib/meta'
import CartaoOntemMeta from './CartaoOntemMeta'

vi.mock('../dados/meta')

const m: MetaMes = {
  mes: '2026-12-01', dias_uteis: 26, vans_ativas: 2, custo_sugerido: 100, meses_base: 1, custo_digitado: null,
  custo_dia_util: 100, retirada_prevista: 1000, meta_calculada: 3600, meta_digitada: null, meta: 3600, meta_dia: 138.46, meta_van: 69.23,
  vans: [{ van_id: 'v1', nome: 'Van 1' }, { van_id: 'v2', nome: 'Van 2' }],
  dias: [
    { data: '2026-12-07', util: true, feriado: null, faturado: 100, meta: 138.46, diferenca: -38.46,
      vans: [{ van_id: 'v1', faturado: 100, meta: 69.23, diferenca: 30.77 }, { van_id: 'v2', faturado: 0, meta: 69.23, diferenca: -69.23 }] },
  ],
  acumulado: { faturado: 100, dias_uteis_ate_hoje: 6, meta_ate_hoje: 830.77, dias_uteis_passados: 6, projecao: 433.33, diferenca: -730.77 },
}

describe('Faturado × meta do dia aberto (Thábata 15/12)', () => {
  it('mostra o dia escolhido na Agenda, com o que falta finalizar', async () => {
    vi.mocked(dados).carregarMeta.mockResolvedValue(m)
    render(<MemoryRouter><CartaoOntemMeta dia="2026-12-07" aFinalizar={new Map([['v2', 186]])} /></MemoryRouter>)
    const faixa = await screen.findByRole('region', { name: 'Faturado × meta do dia' })
    expect(faixa).toHaveTextContent('07/12: faturado × meta')
    expect(faixa).toHaveTextContent('Van 1: R$ 100,00 × R$ 69,23 (+R$ 30,77)')
    expect(faixa).toHaveTextContent('a finalizar R$ 186,00')
    expect(dados.carregarMeta).toHaveBeenCalledWith('2026-12-01')
  })
})
