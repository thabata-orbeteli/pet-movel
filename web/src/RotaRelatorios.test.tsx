import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { describe, expect, it, vi } from 'vitest'
import { Rotas } from './App'

vi.mock('./auth/sessao', () => ({ useSessao: () => ({ carregando: false, usuario: { id: 'u1', nome: 'VAN 01', login: 'VAN 01', perfil: 'van', van_id: 'v1' } }) }))
vi.mock('./paginas/VanDia', () => ({ default: () => <p>Tela da van</p> }))
vi.mock('./componentes/RespostasVan', () => ({ default: () => null }))
vi.mock('./dados/relatorios')

describe('Relatórios fora da van (T77)', () => {
  it('a van que abre /admin/relatorios volta para a tela dela', async () => {
    render(<MemoryRouter initialEntries={['/admin/relatorios']}><Rotas /></MemoryRouter>)
    expect(await screen.findByText('Tela da van')).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: /Relatórios/ })).not.toBeInTheDocument()
  })
})
