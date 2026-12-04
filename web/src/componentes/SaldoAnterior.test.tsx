import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import * as fatura from '../dados/fatura'
import { periodosSaldo } from '../lib/fechamento'
import SaldoAnterior from './SaldoAnterior'

vi.mock('../dados/fatura')
const f = vi.mocked(fatura)

beforeEach(() => {
  vi.resetAllMocks()
  f.carregarAjustesDoMes.mockResolvedValue({ faturaId: null, ajustes: [] })
  f.ajustarFatura.mockResolvedValue()
})

async function escolher(rotulo: string, opcao: string) {
  const u = userEvent.setup()
  await u.click(screen.getByRole('combobox', { name: rotulo }))
  await u.click(await screen.findByRole('option', { name: opcao }))
}

describe('saldo de meses anteriores na ficha do cliente (U09)', () => {
  it('períodos: os 24 meses anteriores e os 5 anos anteriores', () => {
    const p = periodosSaldo('2027-01-01')
    expect(p[0]).toEqual({ valor: '2026-12', rotulo: 'dezembro de 2026' })
    expect(p[23]).toEqual({ valor: '2025-01', rotulo: 'janeiro de 2025' })
    expect(p.slice(24).map((x) => x.rotulo)).toEqual(['ano de 2026', 'ano de 2025', 'ano de 2024', 'ano de 2023', 'ano de 2022'])
  })

  it('lança um saldo por mês e um por ano na fatura do mês atual, com o motivo que o cliente vê', async () => {
    const u = userEvent.setup()
    render(<MemoryRouter><SaldoAnterior clienteId="c1" hoje="2027-01-10" /></MemoryRouter>)
    await waitFor(() => expect(f.carregarAjustesDoMes).toHaveBeenCalledWith('c1', '2027-01-01'))
    expect(screen.getByText(/Entra na fatura de janeiro de 2027/)).toBeInTheDocument()

    await u.click(screen.getByRole('button', { name: 'Lançar saldo' }))
    await u.click(screen.getByRole('button', { name: 'Guardar saldo' }))
    expect(screen.getByRole('alert')).toHaveTextContent('Escolha o mês ou o ano do saldo.')
    await escolher('Mês ou ano do saldo', 'dezembro de 2026')
    await u.type(screen.getByLabelText('Valor'), '150')
    f.carregarAjustesDoMes.mockResolvedValue({
      faturaId: 'fat1',
      ajustes: [{ id: 'a1', valor: 150, motivo: 'Saldo de dezembro de 2026', created_at: '2027-01-10T12:00:00Z', criado_por: 'Carlos' }],
    })
    await u.click(screen.getByRole('button', { name: 'Guardar saldo' }))
    await waitFor(() => expect(f.ajustarFatura).toHaveBeenCalledWith('c1', '2027-01-01', 150, 'Saldo de dezembro de 2026'))
    const lista = within(await screen.findByRole('list', { name: 'Ajustes na fatura de janeiro de 2027' }))
    expect(lista.getByText('Saldo de dezembro de 2026')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Abrir a fatura de janeiro de 2027' })).toHaveAttribute('href', '/admin/faturas/fat1')

    // crédito de um ano inteiro
    await u.click(screen.getByRole('button', { name: 'Lançar saldo' }))
    await escolher('Mês ou ano do saldo', 'ano de 2025')
    await u.type(screen.getByLabelText('Valor'), '40')
    await u.click(screen.getByRole('checkbox', { name: 'É crédito do cliente (diminui a fatura)' }))
    await u.click(screen.getByRole('button', { name: 'Guardar saldo' }))
    await waitFor(() => expect(f.ajustarFatura).toHaveBeenLastCalledWith('c1', '2027-01-01', -40, 'Saldo de 2025'))
  })
})
