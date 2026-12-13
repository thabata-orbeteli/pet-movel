import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import * as dados from '../dados/precos'
import * as pets from '../dados/pets'
import PrecosCliente from './PrecosCliente'

vi.mock('../dados/precos')
vi.mock('../dados/pets')
const m = vi.mocked(dados)

beforeEach(() => {
  vi.resetAllMocks()
  vi.mocked(pets.listarPets).mockResolvedValue([])
  m.listarServicos.mockResolvedValue([{ id: 'banho', nome: 'Banho', descricao: null, ordem: 1, ativo: true }])
  m.listarPrecosProprios.mockResolvedValue([{
    id: 'p1', servico_id: 'banho', valor: 70, valor_novo: 75.25, valor_novo_desde: '2999-01-01', cliente_id: 'c1', pet_id: null,
    cliente: { nome: 'Ana' }, pet: null, servico: { nome: 'Banho' },
  }])
})

describe('PrecosCliente (U57)', () => {
  it('com reajuste por vir, mostra os dois valores e pergunta qual muda', async () => {
    const u = userEvent.setup()
    render(<PrecosCliente clienteId="c1" />)
    expect(await screen.findByText(/a partir de 01\/01\/2999/)).toBeInTheDocument()
    await u.type(screen.getByRole('combobox', { name: 'Serviço' }), 'ban')
    await u.click(await screen.findByRole('option', { name: /Banho/ }))
    await u.type(screen.getByLabelText('Valor'), '72')
    await u.click(screen.getByRole('button', { name: 'Gravar preço' }))
    await u.click(await screen.findByRole('button', { name: /O novo/ }))
    await waitFor(() => expect(m.mudarPrecoProprioComReajuste).toHaveBeenCalledWith('p1', 'novo', 72))
    expect(m.salvarPrecoProprio).not.toHaveBeenCalled()
  })
})
