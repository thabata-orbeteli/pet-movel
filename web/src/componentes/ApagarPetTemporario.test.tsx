import { describe, expect, it, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import ApagarPetTemporario from './ApagarPetTemporario'
import * as fase from '../dados/faseTestes'
import * as pets from '../dados/pets'

vi.mock('../dados/faseTestes', () => ({ lerModoTeste: vi.fn(), previaExclusao: vi.fn(), excluirRegistro: vi.fn() }))
vi.mock('../dados/pets', () => ({ listarPets: vi.fn() }))
const f = vi.mocked(fase)
const p = vi.mocked(pets)

describe('ApagarPetTemporario', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    p.listarPets.mockResolvedValue([{ id: 'p1', nome: 'Thor' } as never])
  })
  it('não aparece fora da Fase de testes', async () => {
    f.lerModoTeste.mockResolvedValue(false)
    const { container } = render(<ApagarPetTemporario clienteId="c1" />)
    await waitFor(() => expect(f.lerModoTeste).toHaveBeenCalled())
    expect(container.textContent).toBe('')
  })
  it('pergunta antes de apagar e não apaga se cancelar', async () => {
    f.lerModoTeste.mockResolvedValue(true)
    f.previaExclusao.mockResolvedValue([{ tabela: 'pet', rotulo: 'Pet', quantidade: 1, bucket: null, fotos: null }])
    const confirmar = vi.spyOn(window, 'confirm').mockReturnValue(false)
    render(<ApagarPetTemporario clienteId="c1" />)
    fireEvent.click(await screen.findByRole('button', { name: 'Apagar pet' }))
    await waitFor(() => expect(confirmar).toHaveBeenCalled())
    expect(confirmar.mock.calls[0][0]).toContain('Apagar o pet Thor?')
    expect(f.excluirRegistro).not.toHaveBeenCalled()
  })
})
