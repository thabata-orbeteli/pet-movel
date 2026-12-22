import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import * as clientes from '../dados/clientes'
import Clientes from './Clientes'

vi.mock('../dados/clientes', async (orig) => ({
  ...(await orig<typeof import('../dados/clientes')>()),
  listarClientes: vi.fn(), listarFrequenciasClientes: vi.fn(),
}))
vi.mock('../componentes/AvisoPredios', () => ({ default: () => null }))
vi.mock('../componentes/AvisosDoAssunto', () => ({ default: () => null }))
vi.mock('../componentes/BotaoExportarCadastros', () => ({ default: () => null }))
const c = vi.mocked(clientes)

const cli = (id: string, nome: string) => ({
  id, nome, torre: null, apto: null, bairro: 'Centro', rua: null, numero: null, ativo: true, completar_endereco: false,
  condominio: null, pets: [], sem_contato: false,
})

beforeEach(() => {
  c.listarClientes.mockResolvedValue([cli('1', 'Ana'), cli('2', 'Bruno'), cli('3', 'Carla')] as never)
  c.listarFrequenciasClientes.mockResolvedValue(new Map([['1', 'Semanal'], ['2', 'Quinzenal']]))
})

describe('Clientes · filtro de frequência (Tata 22/12)', () => {
  it('mostra só as frequências que têm cliente e filtra a lista', async () => {
    const u = userEvent.setup()
    render(<MemoryRouter><Clientes /></MemoryRouter>)
    expect(await screen.findByText('3 clientes')).toBeInTheDocument()
    // caixinhas, como "Só com pendência"; só as frequências que têm cliente
    expect(await screen.findByRole('checkbox', { name: 'Semanal (1)' })).toBeInTheDocument()
    expect(screen.queryByRole('checkbox', { name: /A cada 3 semanas/ })).not.toBeInTheDocument()
    expect(screen.queryByRole('combobox', { name: 'Frequência' })).not.toBeInTheDocument()
    await u.click(screen.getByRole('checkbox', { name: 'Quinzenal (1)' }))
    expect(screen.getByText('1 cliente')).toBeInTheDocument()
    expect(within(screen.getByRole('list')).getByText('Bruno')).toBeInTheDocument()
    expect(screen.queryByText('Ana')).not.toBeInTheDocument()
    await u.click(screen.getByRole('checkbox', { name: 'Semanal (1)' }))
    expect(screen.getByText('2 clientes')).toBeInTheDocument()
  })
})
