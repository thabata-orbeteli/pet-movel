import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { describe, expect, it, vi } from 'vitest'
import { RotasCobranca } from '../App'

vi.mock('./FaturaPublica', () => ({ default: () => <p>Fatura do link</p> }))

describe('Endereço de cobrança (Tata 22/12)', () => {
  it('sem o código da fatura: só o aviso, sem tela de login', () => {
    render(<MemoryRouter initialEntries={['/']}><RotasCobranca /></MemoryRouter>)
    expect(screen.getByText(/abra o link completo/)).toBeInTheDocument()
    expect(screen.queryByLabelText(/senha/i)).not.toBeInTheDocument()
  })
  it('/entrar também não abre o login', () => {
    render(<MemoryRouter initialEntries={['/entrar']}><RotasCobranca /></MemoryRouter>)
    expect(screen.getByText(/abra o link completo/)).toBeInTheDocument()
  })
  it('com o código abre a fatura', () => {
    render(<MemoryRouter initialEntries={['/f/abc']}><RotasCobranca /></MemoryRouter>)
    expect(screen.getByText('Fatura do link')).toBeInTheDocument()
  })
})
