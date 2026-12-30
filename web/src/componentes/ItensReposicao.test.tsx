import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import ItensReposicao from './ItensReposicao'
import * as dados from '../dados/itensReposicao'

vi.mock('../dados/itensReposicao')
const d = vi.mocked(dados)

describe('Pedidos de reposição (cadastro do Carlos, U111)', () => {
  beforeEach(() => {
    d.listarItensReposicao.mockResolvedValue([
      { id: 'i1', nome: 'Repor shampoo', ativo: true, ordem: 1 },
      { id: 'i2', nome: 'Toalhas', ativo: false, ordem: 2 },
    ])
    d.criarItemReposicao.mockResolvedValue()
    d.mudarItemReposicao.mockResolvedValue()
  })

  it('cria, desativa e mostra o desativado esmaecido', async () => {
    const u = userEvent.setup()
    render(<ItensReposicao />)
    expect(await screen.findByText('Toalhas · desativado')).toBeInTheDocument()
    await u.click(screen.getByRole('button', { name: '+ Item' }))
    await u.type(screen.getByLabelText('Nome do novo item'), 'Repor perfume')
    await u.click(screen.getByRole('button', { name: 'Salvar' }))
    expect(d.criarItemReposicao).toHaveBeenCalledWith('Repor perfume')
    await u.click(screen.getByRole('button', { name: 'Desativar Repor shampoo' }))
    await waitFor(() => expect(d.mudarItemReposicao).toHaveBeenCalledWith('i1', { ativo: false }))
    expect(d.listarItensReposicao).toHaveBeenCalledTimes(3)
  })

  it('mostra em ordem alfabética, sem ligar para acento e maiúscula, com os desativados no fim', async () => {
    d.listarItensReposicao.mockResolvedValue([
      { id: 'i1', nome: 'Hidratação', ativo: true, ordem: 1 },
      { id: 'i2', nome: 'álcool', ativo: true, ordem: 2 },
      { id: 'i3', nome: 'Adesivos Macho', ativo: true, ordem: 3 },
      { id: 'i5', nome: 'Toalhas', ativo: false, ordem: 0 },
      { id: 'i4', nome: 'Aventais', ativo: false, ordem: 5 },
    ])
    render(<ItensReposicao />)
    await screen.findByText('Hidratação')
    expect(screen.getAllByRole('listitem').map((l) => l.querySelector('span')?.textContent))
      .toEqual(['Adesivos Macho', 'álcool', 'Hidratação', 'Aventais · desativado', 'Toalhas · desativado'])
  })
})
