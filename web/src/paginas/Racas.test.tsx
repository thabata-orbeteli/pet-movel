import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import * as dados from '../dados/precos'
import Racas from './Racas'

vi.mock('../dados/precos')
const m = vi.mocked(dados)

beforeEach(() => {
  vi.resetAllMocks()
  m.listarEspecies.mockResolvedValue([{ id: 'cao', nome: 'Cão' }, { id: 'gato', nome: 'Gato' }])
  m.listarRacas.mockResolvedValue([
    { id: 'shih', especie_id: 'cao', nome: 'Shih Tzu', porte_padrao: 'P', pelagem_padrao: 'Longa', ativa: true },
    { id: 'persa', especie_id: 'gato', nome: 'Persa', porte_padrao: 'P', pelagem_padrao: 'Longa', ativa: true },
  ])
  m.criarRaca.mockResolvedValue()
})

describe('Raças (Configurações, U96)', () => {
  it('lista as raças da espécie e cria raça nova com porte e pelagem', async () => {
    const u = userEvent.setup()
    render(<MemoryRouter><Racas /></MemoryRouter>)
    expect(await screen.findByText('Shih Tzu')).toBeInTheDocument()
    expect(screen.queryByText('Persa')).not.toBeInTheDocument()
    await u.click(screen.getByRole('button', { name: '+ Raça' }))
    await u.type(screen.getByLabelText('Nome da raça'), 'Basenji')
    await u.click(screen.getByRole('button', { name: 'Salvar' }))
    await waitFor(() => expect(m.criarRaca).toHaveBeenCalledWith('cao', 'Basenji', null, null))
  })
})
