import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import * as dados from '../dados/reservas'
import Reservas from './Reservas'

vi.mock('../dados/reservas')
const d = vi.mocked(dados)

function base(saldo = 1500): dados.DadosReservas {
  return {
    vans: [{ id: 'v1', nome: 'Van 1' }, { id: 'v2', nome: 'Van 2' }, { id: 'v3', nome: 'Van 3' }],
    prestadores: [{ id: 'p1', nome: 'Ana', ativo: true }, { id: 'p2', nome: 'Bia', ativo: true }],
    reservas: [{
      id: 'r1', prestador_id: 'p1', prestador: 'Ana', saldo_inicial: 1000, valor_mensal: 250, mes_inicio: '2026-11-01', ativa: true, saldo,
      divisao: [{ van_id: 'v1', percentual: 60 }, { van_id: 'v2', percentual: 40 }],
      movimentos: [
        { id: 'm2', tipo: 'guardado', valor: 250, mes: '2026-12-01', data: '2026-12-01', observacao: null },
        { id: 'm1', tipo: 'guardado', valor: 250, mes: '2026-11-01', data: '2026-11-01', observacao: null },
      ],
    }],
  }
}

beforeEach(() => {
  vi.resetAllMocks()
  vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-03T15:00:00Z') })
  d.carregarReservas.mockResolvedValue(base())
  d.usarReserva.mockResolvedValue('mov')
  d.salvarReserva.mockResolvedValue('r2')
})
afterEach(() => { vi.useRealTimers() })

const abrir = () => render(<MemoryRouter><Reservas /></MemoryRouter>)

describe('Reservas de férias (T73)', () => {
  it('mostra saldo, valor mensal, divisão e movimentos; carrega com o mês de hoje', async () => {
    abrir()
    const r = within(await screen.findByRole('region', { name: 'Reserva de Ana' }))
    expect(d.carregarReservas).toHaveBeenCalledWith('2026-12-01')
    expect(r.getByLabelText('Saldo de Ana')).toHaveTextContent('R$ 1.500,00')
    expect(r.getByText(/R\$ 250,00 por mês/)).toBeInTheDocument()
    expect(r.getByText(/Van 1 60% · Van 2 40%/)).toBeInTheDocument()
    expect(r.getAllByText('Guardado')).toHaveLength(2)
  })

  it('usar chama usar_reserva e recarrega com o saldo menor', async () => {
    const u = userEvent.setup()
    abrir()
    const r = within(await screen.findByRole('region', { name: 'Reserva de Ana' }))
    await u.click(r.getByRole('button', { name: 'Usar a reserva' }))
    const f = within(r.getByRole('group', { name: 'Usar a reserva de Ana' }))
    await u.type(f.getByLabelText('Valor a usar'), '400')
    await u.type(f.getByLabelText('Observação'), 'Férias de janeiro')
    d.carregarReservas.mockResolvedValue(base(1100))
    await u.click(f.getByRole('button', { name: 'Confirmar uso' }))
    expect(d.usarReserva).toHaveBeenCalledWith('r1', 400, '2026-12-03', 'Férias de janeiro')
    expect(await screen.findByLabelText('Saldo de Ana')).toHaveTextContent('R$ 1.100,00')
    expect(d.carregarReservas).toHaveBeenCalledTimes(2)
  })

  it('valor maior que o saldo mostra o erro do banco', async () => {
    const u = userEvent.setup()
    d.usarReserva.mockRejectedValueOnce(new Error('Valor maior que o saldo da reserva (R$ 1500,00)'))
    abrir()
    const r = within(await screen.findByRole('region', { name: 'Reserva de Ana' }))
    await u.click(r.getByRole('button', { name: 'Usar a reserva' }))
    const f = within(r.getByRole('group', { name: 'Usar a reserva de Ana' }))
    await u.type(f.getByLabelText('Valor a usar'), '2000')
    await u.click(f.getByRole('button', { name: 'Confirmar uso' }))
    expect(await f.findByRole('alert')).toHaveTextContent('Valor maior que o saldo da reserva')
    expect(d.carregarReservas).toHaveBeenCalledTimes(1)
  })

  it('nova reserva: pessoa e vans em lista suspensa; percentuais que não somam 100 não salvam', async () => {
    const u = userEvent.setup()
    abrir()
    await u.click(await screen.findByRole('button', { name: '+ Nova reserva' }))
    const f = within(screen.getByRole('group', { name: 'Nova reserva' }))
    await u.click(f.getByLabelText(/Pessoa/))
    expect(screen.queryByRole('option', { name: 'Ana' })).not.toBeInTheDocument() // já tem reserva
    await u.click(screen.getByRole('option', { name: 'Bia' }))
    await u.type(f.getByLabelText('Valor mensal'), '300')
    await u.click(f.getByLabelText('Van 1'))
    await u.click(screen.getByRole('option', { name: 'Van 2' }))
    await u.clear(f.getByLabelText('Percentual 1'))
    await u.type(f.getByLabelText('Percentual 1'), '70')
    await u.click(f.getByRole('button', { name: 'Salvar reserva' }))
    expect(f.getByRole('alert')).toHaveTextContent('somam 70%')
    expect(d.salvarReserva).not.toHaveBeenCalled()
    await u.click(f.getByRole('button', { name: '+ Outra van' }))
    await u.click(f.getByLabelText('Van 2'))
    expect(screen.queryByRole('option', { name: 'Van 2' })).not.toBeInTheDocument()
    await u.click(screen.getByRole('option', { name: 'Van 3' }))
    await u.type(f.getByLabelText('Percentual 2'), '30')
    await u.click(f.getByRole('button', { name: 'Salvar reserva' }))
    expect(d.salvarReserva).toHaveBeenCalledWith(expect.objectContaining({
      id: null, prestador_id: 'p2', valor_mensal: 300, mes_inicio: '2026-12-01',
      divisao: [{ van_id: 'v2', percentual: 70 }, { van_id: 'v3', percentual: 30 }],
    }))
  })
})
