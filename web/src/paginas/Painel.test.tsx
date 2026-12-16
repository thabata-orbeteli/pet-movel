import { render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { describe, expect, it, vi } from 'vitest'
import * as dados from '../dados/painel'
import Painel from './Painel'

vi.mock('../dados/painel')
vi.mock('../lib/van', async (orig) => ({ ...(await orig<typeof import('../lib/van')>()), hojeSP: () => '2026-12-16' }))
const d = vi.mocked(dados)

describe('Painel do negócio (item 10)', () => {
  it('mostra hoje, bairros e atalhos para Relatórios e Previsão; parte que falhou não derruba o resto', async () => {
    d.carregarPainel.mockResolvedValue({
      mes: '2026-12-01', relatorios: null, meta: null, previsao: null,
      contas: [{ id: 'c', vencimento: '2026-12-10', valor: 120, descricao: 'Luz', categoria_id: null, fornecedor_id: null, conta_fixa_id: null, nf: null, mes: '2026-12-01' }],
      painel: {
        mes: '2026-12-01',
        hoje: { data: '2026-12-16', agendados: 3, em_andamento: 1, finalizados: 2, cancelados: 0, vans: [{ van: 'Van 1', total: 6, finalizados: 2 }] },
        regioes: [{ bairro: 'Jardim', atendimentos: 4, pets: 6 }],
        semana: [],
      },
      erros: ['Sem permissão'],
    })
    render(<MemoryRouter><Painel /></MemoryRouter>)
    const hoje = await screen.findByRole('region', { name: 'Hoje' })
    expect(within(hoje).getByText('2/6')).toBeInTheDocument()
    expect(within(hoje).getByText('2 de 6')).toBeInTheDocument()
    expect(screen.getByRole('list', { name: 'Bairros' })).toHaveTextContent('Jardim')
    expect(screen.getByRole('region', { name: 'Destaques' })).toHaveTextContent('1 conta vencida')
    expect(screen.getByRole('alert')).toHaveTextContent('Parte do painel não carregou: Sem permissão')
    expect(screen.getByRole('link', { name: 'Previsão de despesas' })).toHaveAttribute('href', '/admin/relatorios?mes=2026-12&aba=previsao')
    expect(d.carregarPainel).toHaveBeenCalledWith('2026-12-01')
  })
})
