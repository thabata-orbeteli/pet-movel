import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import * as dados from '../dados/pedidosEquipe'
import type { Pedido } from '../lib/pedidosEquipe'
import PedidosEquipe from './PedidosEquipe'

vi.mock('../dados/pedidosEquipe')
const d = vi.mocked(dados)

const pedido = (x: Partial<Pedido>): Pedido => ({
  id: 'p1', vanId: 'v1', aba: 'reposicao', texto: 'Shampoo', quemPediu: 'a', quemNome: 'Angélica', hora: '2026-12-01T13:00:00Z',
  resolvidoEm: null, comentario: null, reforcos: [], ...x,
})

beforeEach(() => {
  vi.resetAllMocks()
  d.carregarPedidosAdmin.mockImplementation(async (periodo): Promise<dados.DadosPedidosAdmin> => periodo
    ? { pedidos: [pedido({ resolvidoEm: '2026-12-03T13:00:00Z', comentario: 'Comprado' })], vans: { v1: 'Van 1' } }
    : { pedidos: [pedido({}), pedido({ id: 'p2', vanId: 'v2', texto: 'Perfume' }), pedido({ id: 'p3', aba: 'reparo', texto: 'Torneira' })],
        vans: { v1: 'Van 1', v2: 'Van 2' } })
  d.resolverPedido.mockResolvedValue()
})

describe('Pedidos da equipe do Carlos (U47)', () => {
  it('abertos agrupados por van; "OK, resolvido" com comentário', async () => {
    const u = userEvent.setup()
    render(<MemoryRouter><PedidosEquipe /></MemoryRouter>)
    const van1 = within(await screen.findByRole('region', { name: 'Van 1' }))
    expect(van1.getByText('Shampoo')).toBeInTheDocument()
    expect(within(screen.getByRole('region', { name: 'Van 2' })).getByText('Perfume')).toBeInTheDocument()
    expect(screen.queryByText('Torneira')).not.toBeInTheDocument()
    expect(screen.getByRole('tab', { name: 'Reparos (1)' })).toBeInTheDocument()
    await u.type(van1.getByLabelText('Comentário (opcional)'), 'Comprei no atacado')
    await u.click(van1.getByRole('button', { name: 'OK, resolvido' }))
    expect(d.resolverPedido).toHaveBeenCalledWith('p1', 'Comprei no atacado')
    await waitFor(() => expect(d.carregarPedidosAdmin).toHaveBeenCalledTimes(2))
  })

  it('relatório por período com dias até resolver e planilha', async () => {
    const u = userEvent.setup()
    render(<MemoryRouter><PedidosEquipe /></MemoryRouter>)
    const r = within(await screen.findByRole('region', { name: 'Relatório de pedidos' }))
    await u.click(r.getByRole('button', { name: 'Ver' }))
    expect(await r.findByText('Comprado')).toBeInTheDocument()
    expect(r.getByText('2')).toBeInTheDocument()
    expect(r.getByRole('button', { name: 'Baixar planilha: Pedidos da equipe' })).toBeInTheDocument()
  })
})
