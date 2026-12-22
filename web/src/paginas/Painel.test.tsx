import { render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { describe, expect, it, vi } from 'vitest'
import * as dados from '../dados/painel'
import Painel from './Painel'

vi.mock('../dados/painel')
vi.mock('../dados/hojePainel', () => ({ carregarHojeExtra: async () => ({ cobrancas: 0, caixas: [{ van: 'Van 1', data: '2026-12-15' }], pedidos: ['Repor shampoo'] }) }))
vi.mock('../lib/van', async (orig) => ({ ...(await orig<typeof import('../lib/van')>()), hojeSP: () => '2026-12-16' }))
const d = vi.mocked(dados)

describe('Painel do negócio (item 10)', () => {
  it('mostra hoje, sem bairros e sem atalhos no título; parte que falhou não derruba o resto', async () => {
    d.carregarPainel.mockResolvedValue({
      mes: '2026-12-01', relatorios: null, meta: null, previsao: null,
      contas: [{ id: 'c', vencimento: '2026-12-10', valor: 120, descricao: 'Luz', categoria_id: null, fornecedor_id: null, conta_fixa_id: null, nf: null, mes: '2026-12-01' }],
      painel: {
        mes: '2026-12-01',
        hoje: { data: '2026-12-16', agendados: 3, em_andamento: 1, finalizados: 2, cancelados: 0, vans: [{ van: 'Van 1', total: 6, finalizados: 2 }] },
        regioes: [{ bairro: 'Jardim', atendimentos: 4, pets: 6 }],
        semana: [],
      },
      pendencias: {
        hoje: '2026-12-16',
        dias_passados: [{ data: '2026-12-08', sem_finalizar: 1, sem_preco: 0 }],
        dias_sem_trabalho: [{ data: '2026-12-26', motivo: 'Pós Natal', atendimentos: 5 }],
        avisar_hoje: [{ id: 'x', van: 'Van 2', cliente: 'Maria', motivo: 'portão fechado', hora: '2026-12-16T13:05:00Z' }],
        pedidos_encaixe: 0,
      },
      avisos: [{ id: 'av', tipo: 'conflito', texto: 'Van 1 registrou algo estranho', data: '2026-12-16', created_at: '2026-12-16T12:00:00Z', link: null }],
      erros: ['Sem permissão'],
    })
    render(<MemoryRouter><Painel /></MemoryRouter>)
    const agora = await screen.findByRole('region', { name: 'Agora nas vans' })
    expect(within(agora).getByText('2/6')).toBeInTheDocument()
    expect(within(agora).getByText('2 de 6')).toBeInTheDocument()
    expect(screen.queryByText('Jardim')).not.toBeInTheDocument()   // U86: bairros e dias da semana ficam em Relatórios
    expect(screen.queryByRole('region', { name: 'Destaques' })).not.toBeInTheDocument()   // Tata 20/12: saiu
    expect(screen.getByRole('alert')).toHaveTextContent('Parte do painel não carregou: Sem permissão')
    expect(screen.queryByRole('navigation', { name: 'Atalhos' })).not.toBeInTheDocument()   // Tata 20/12: saiu do Painel
    expect(d.carregarPainel).toHaveBeenCalledWith('2026-12-01')
    // Thábata 19/12 (item 9): parte própria de Avisos, com o que a van pediu e o sino
    const avisos = screen.getByRole('region', { name: 'Avisos' })
    expect(within(avisos).getByText(/Maria: portão fechado/)).toBeInTheDocument()
    expect(within(avisos).getByText('Agenda (1)')).toBeInTheDocument()   // Tata 20/12
    expect(within(avisos).getByText('Van 1 registrou algo estranho')).toBeInTheDocument()
    // U113: "Hoje" é a lista do que fazer (absorveu "Falta resolver"), cada linha com o link da ação
    const pend = screen.getByRole('region', { name: 'Hoje' })
    expect(within(pend).getByText(/Venceu: Luz/)).toBeInTheDocument()
    expect(within(pend).getByRole('link', { name: 'Pagar' })).toHaveAttribute('href', '/admin/despesas?aba=a-pagar&marcar=c')
    expect(await within(pend).findByText('Van 1, 15/12')).toBeInTheDocument()
    expect(within(pend).getByRole('link', { name: 'Conferir' })).toHaveAttribute('href', '/admin/caixas')
    expect(within(pend).getByText('Repor shampoo')).toBeInTheDocument()
    expect(within(pend).getByText('1 sem finalizar')).toBeInTheDocument()
    expect(within(pend).getByRole('link', { name: 'Finalizar' })).toHaveAttribute('href', '/admin?dia=2026-12-08')
    expect(within(pend).getByText(/26\/12 · Pós Natal/)).toBeInTheDocument()
    expect(within(pend).getByRole('link', { name: 'Mudar de dia' })).toHaveAttribute('href', '/admin?dia=2026-12-26')
  })
})
