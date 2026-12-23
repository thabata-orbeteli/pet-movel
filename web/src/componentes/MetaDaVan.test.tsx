import { render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import * as dados from '../dados/meta'
import type { MetaMes } from '../lib/meta'
import MetaDaVan, { useMetaDoDia } from './MetaDaVan'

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

function Tela({ dia }: { dia: string }) {
  const meta = useMetaDoDia(dia)
  return <><MetaDaVan meta={meta} vanId="v1" /><MetaDaVan meta={meta} vanId="v2" aFinalizar={186} /></>
}

describe('Faturado × meta dentro da van, do dia aberto (Thábata 15/12 e 23/12)', () => {
  it('mostra o dia escolhido na Agenda, com o que falta finalizar', async () => {
    vi.mocked(dados).carregarMeta.mockResolvedValue(m)
    render(<Tela dia="2026-12-07" />)
    const van1 = await screen.findByRole('group', { name: 'Faturado × meta · Van 1' })
    expect(van1).toHaveTextContent('R$ 100,00 de R$ 69,23')
    expect(van1).toHaveAttribute('title', expect.stringMatching(/^Passou da meta em/))
    const van2 = screen.getByRole('group', { name: 'Faturado × meta · Van 2' })
    expect(van2).toHaveTextContent('a finalizar R$ 186,00')
    expect(dados.carregarMeta).toHaveBeenCalledWith('2026-12-01')
  })
  it('sem meta carregada não mostra nada', async () => {
    vi.mocked(dados).carregarMeta.mockRejectedValue(new Error('x'))
    const { container } = render(<Tela dia="2026-12-07" />)
    await vi.waitFor(() => expect(dados.carregarMeta).toHaveBeenCalled())
    expect(container).toBeEmptyDOMElement()
  })
})
