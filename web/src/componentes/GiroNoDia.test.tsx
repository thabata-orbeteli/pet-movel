import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import * as dados from '../dados/giro'
import GiroNoDia from './GiroNoDia'

vi.mock('../dados/giro')
vi.mock('../lib/van', async (o) => ({ ...(await o<typeof import('../lib/van')>()), hojeSP: () => '2026-12-20' }))
const d = vi.mocked(dados)

beforeEach(() => {
  vi.resetAllMocks()
  d.carregarGiroNoDia.mockResolvedValue({
    data: '2026-12-15', saldo_conta: 1000, caixa_vans: 40, a_receber: 70, clientes_devendo: 1, servicos_sem_preco: 2,
    a_pagar: { contas: 150, cartao: 300, prestadores: 0, multas: 50, credito_clientes: 160, reservas: 170, total: 830 }, giro: 280,
  })
})

describe('giro num dia (U30, D-155)', () => {
  it('calcula no dia escolhido com o saldo digitado', async () => {
    render(<GiroNoDia />)
    fireEvent.change(screen.getByLabelText('Dia'), { target: { value: '2026-12-15' } })
    fireEvent.change(screen.getByLabelText(/saldo da conta nesse dia/i), { target: { value: '1.000,00' } })
    fireEvent.click(screen.getByRole('button', { name: /calcular/i }))
    await waitFor(() => expect(d.carregarGiroNoDia).toHaveBeenCalledWith('2026-12-15', 1000))
    expect(await screen.findByText('R$ 280,00')).toBeInTheDocument()
    expect(screen.getByText(/giro no fim do dia 15\/12\/2026/i)).toBeInTheDocument()
    expect(screen.getByText(/2 serviços sem preço/)).toBeInTheDocument()
  })

  it('mostra o erro do banco', async () => {
    d.carregarGiroNoDia.mockRejectedValue(new Error('Escolha hoje ou um dia que já passou'))
    render(<GiroNoDia />)
    fireEvent.click(screen.getByRole('button', { name: /calcular/i }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Escolha hoje')
  })
})
