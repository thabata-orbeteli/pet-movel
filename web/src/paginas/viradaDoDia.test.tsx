import { act, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import * as caixa from '../dados/caixa'
import * as ponto from '../dados/ponto'
import * as van from '../dados/van'
import VanCaixa from './VanCaixa'
import VanDia from './VanDia'
import VanPonto from './VanPonto'

vi.mock('../dados/van')
vi.mock('../dados/caixa')
vi.mock('../dados/ponto')
vi.mock('../auth/sessao', () => ({ useSessao: () => ({ usuario: { id: 'u1', nome: 'VAN 01', perfil: 'van', van_id: 'v1', empresa_id: 'e1' } }) }))
vi.mock('../lib/fila', async (original) => ({ ...(await original<typeof import('../lib/fila')>()), filaDaVan: () => null }))

beforeEach(() => {
  vi.resetAllMocks()
  vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval', 'Date'] })
  vi.setSystemTime(new Date('2026-12-03T23:59:30-03:00'))
  vi.mocked(van.assinarDiaVan).mockReturnValue(() => {})
  vi.mocked(caixa.assinarCaixa).mockReturnValue(() => {})
  vi.mocked(van.carregarDiaVan).mockImplementation(async (_v, data) => ({
    data, vanId: 'v1', atendimentos: [], contatos: [], guardadaEm: new Date().toISOString(), semSinal: false,
  }))
  vi.mocked(caixa.carregarCaixa).mockImplementation(async (_v, data) => ({
    caixa: data === '2026-12-03' ? { id: 'cx', data, saldo_inicial: 100, fechado_em: null } : null,
    movimentos: [], categorias: [], clientes: [], equipe: [], clienteDoAtendimento: {},
  }))
  vi.mocked(ponto.carregarPonto).mockResolvedValue({ pessoas: [{ id: 'b', nome: 'José Bispo', na_escala: true }], hoje: {} })
})
afterEach(() => { vi.useRealTimers() })

const virar = async () => {
  vi.setSystemTime(new Date('2026-12-04T00:00:30-03:00'))
  await act(async () => { vi.advanceTimersByTime(60_000) })
}

describe('virada do dia com o celular aberto (R32)', () => {
  it('lista do dia passa para o dia novo sozinha', async () => {
    render(<MemoryRouter><VanDia /></MemoryRouter>)
    expect(await screen.findByText(/Quinta, 3\/12/)).toBeInTheDocument()
    await virar()
    expect(await screen.findByText(/Sexta, 4\/12/)).toBeInTheDocument()
    expect(van.carregarDiaVan).toHaveBeenLastCalledWith('v1', '2026-12-04')
  })

  it('caixa do dia novo pede para abrir', async () => {
    render(<MemoryRouter><VanCaixa /></MemoryRouter>)
    expect(await screen.findByText('Sobrou do dia anterior: R$ 100,00 · reforço de caixa: R$ 0,00')).toBeInTheDocument()
    await virar()
    expect(await screen.findByRole('region', { name: 'Abrir o caixa' })).toBeInTheDocument()
    expect(caixa.carregarCaixa).toHaveBeenLastCalledWith('v1', '2026-12-04')
  })

  it('ponto recarrega no dia novo', async () => {
    render(<VanPonto />)
    await screen.findByRole('heading', { name: 'Ponto do José Bispo' })
    const antes = vi.mocked(ponto.carregarPonto).mock.calls.length
    await virar()
    expect(vi.mocked(ponto.carregarPonto).mock.calls.length).toBeGreaterThan(antes)
  })
})
