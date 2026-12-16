import { describe, expect, it, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import ApagarPetTemporario from './ApagarPetTemporario'
import * as fase from '../dados/faseTestes'
import * as pets from '../dados/pets'

vi.mock('../dados/faseTestes', () => ({ lerModoTeste: vi.fn(), previaExclusao: vi.fn(), excluirRegistro: vi.fn() }))
vi.mock('../dados/pets', () => ({ listarPets: vi.fn(), previaJuntarPets: vi.fn(), juntarPets: vi.fn() }))
const f = vi.mocked(fase)
const p = vi.mocked(pets)

describe('ApagarPetTemporario', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    p.listarPets.mockResolvedValue([{ id: 'p1', nome: 'Pet 1' }, { id: 'p2', nome: 'Shitzu' }] as never)
  })
  it('não aparece fora da Fase de testes', async () => {
    f.lerModoTeste.mockResolvedValue(false)
    const { container } = render(<ApagarPetTemporario clienteId="c1" />)
    await waitFor(() => expect(f.lerModoTeste).toHaveBeenCalled())
    expect(container.textContent).toBe('')
  })
  it('passa tudo para o pet escolhido depois de confirmar', async () => {
    f.lerModoTeste.mockResolvedValue(true)
    p.previaJuntarPets.mockResolvedValue({ atendimentos: 3, agenda_fixa: 1, precos: 2 })
    const confirmar = vi.spyOn(window, 'confirm').mockReturnValue(false)
    render(<ApagarPetTemporario clienteId="c1" />)
    fireEvent.click((await screen.findAllByRole('button', { name: 'Apagar pet' }))[0])
    await userEvent.setup().type(screen.getByRole('combobox', { name: 'Passar tudo para' }), 'shi')
    fireEvent.click(await screen.findByRole('option', { name: /Shitzu/ }))
    fireEvent.click(screen.getByRole('button', { name: 'Passar tudo e apagar' }))
    await waitFor(() => expect(confirmar).toHaveBeenCalled())
    expect(confirmar.mock.calls[0][0]).toContain('3 atendimento(s)')
    expect(p.juntarPets).not.toHaveBeenCalled()
    confirmar.mockReturnValue(true)
    fireEvent.click(screen.getByRole('button', { name: 'Passar tudo e apagar' }))
    await waitFor(() => expect(p.juntarPets).toHaveBeenCalledWith('p2', 'p1'))
  })
})
