import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import * as dados from '../dados/precos'
import ReajustePrecosProprios from './ReajustePrecosProprios'

vi.mock('../dados/precos')
const m = vi.mocked(dados)

const proprio = (id: string, cliente: string, nome: string): dados.PrecoProprio => ({
  id, servico_id: 'banho', valor: 70, cliente_id: cliente, pet_id: null,
  cliente: { nome }, pet: null, servico: { nome: 'Banho' },
})

beforeEach(() => vi.resetAllMocks())

describe('ReajustePrecosProprios (U57)', () => {
  it('prévia só com os marcados e confirma', async () => {
    const u = userEvent.setup()
    const onFeito = vi.fn()
    m.reajustarPrecosProprios.mockResolvedValue([
      { preco_id: 'p1', cliente_id: 'c1', cliente: 'Ana', pet: null, servico: 'Banho', atual: 70, novo: 75.25 },
    ])
    render(<ReajustePrecosProprios proprios={[proprio('p1', 'c1', 'Ana'), proprio('p2', 'c2', 'Bia')]} onFeito={onFeito} />)
    expect(screen.getByText('Clientes (2 de 2 marcados)')).toBeInTheDocument()
    await u.click(screen.getByRole('checkbox', { name: 'Bia' }))
    await u.type(screen.getByLabelText('A partir de'), '2027-01-01')
    await u.type(screen.getByLabelText('Percentual dos preços próprios'), '7,5')
    await u.click(screen.getByRole('button', { name: 'Ver prévia' }))
    await waitFor(() => expect(m.reajustarPrecosProprios).toHaveBeenCalledWith('2027-01-01', 7.5, ['c1'], false))
    expect(await screen.findByRole('list', { name: 'Prévia do reajuste' })).toHaveTextContent(/R\$\s70,00 → R\$\s75,25/)
    await u.click(screen.getByRole('button', { name: 'Confirmar reajuste' }))
    await waitFor(() => expect(m.reajustarPrecosProprios).toHaveBeenLastCalledWith('2027-01-01', 7.5, ['c1'], true))
    expect(onFeito).toHaveBeenCalled()
    expect(await screen.findByRole('status')).toHaveTextContent('1 preço reajustado a partir de 01/01/2027.')
  })
})
