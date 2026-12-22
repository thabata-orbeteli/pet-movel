import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import * as dados from '../dados/precos'
import TempoServicos from './TempoServicos'

vi.mock('../dados/precos')
const m = vi.mocked(dados)

beforeEach(() => {
  vi.resetAllMocks()
  m.listarServicos.mockResolvedValue([
    { id: 'banho', nome: 'Banho', descricao: null, ordem: 1, ativo: true, peso_capacidade: 0, tempo_min: 40 },
    { id: 'unhas', nome: 'Corte de unhas', descricao: null, ordem: 7, ativo: true, peso_capacidade: 0.4, tempo_min: 15 },
  ])
  m.mudarServico.mockResolvedValue()
})

describe('Tempo do serviço (U97)', () => {
  it('mostra os minutos e grava o tempo novo ao sair do campo; sem a palavra "peso"', async () => {
    const u = userEvent.setup()
    render(<TempoServicos />)
    const unhas = await screen.findByLabelText('Tempo do serviço · Corte de unhas (min)')
    expect(unhas).toHaveValue('15')
    expect(screen.getByText(/Serve para calcular quantos pets cabem na van/)).toBeInTheDocument()
    expect(screen.queryByText(/peso/i)).not.toBeInTheDocument()
    await u.clear(unhas)
    await u.type(unhas, '20')
    await u.tab()
    await waitFor(() => expect(m.mudarServico).toHaveBeenCalledWith('unhas', { tempo_min: 20 }))
  })
  it('recusa valor fora de 0 a 300', async () => {
    const u = userEvent.setup()
    render(<TempoServicos />)
    const banho = await screen.findByLabelText('Tempo do serviço · Banho (min)')
    await u.clear(banho)
    await u.type(banho, '301')
    await u.tab()
    expect(banho).toHaveAttribute('aria-invalid', 'true')
    expect(m.mudarServico).not.toHaveBeenCalled()
  })
})
