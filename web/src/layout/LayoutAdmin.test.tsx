import { describe, expect, it, vi } from 'vitest'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router'
import { LayoutAdmin } from './Layouts'

vi.mock('../auth/sessao', () => ({ useSessao: () => ({ carregando: false, usuario: { nome: 'Carlos', perfil: 'admin' }, sair: () => {} }) }))

function abrir(rota = '/admin/clientes') {
  return render(
    <MemoryRouter initialEntries={[rota]}>
      <Routes><Route element={<LayoutAdmin />}><Route path="*" element={<p>tela</p>} /></Route></Routes>
    </MemoryRouter>,
  )
}

describe('LayoutAdmin com o menu novo (Tata 19/12)', () => {
  it('barra de baixo: 5 telas + Mais, que abre os 3 grupos', async () => {
    abrir()
    const barras = screen.getAllByRole('navigation', { name: 'Menu' })
    const barra = barras[barras.length - 1]
    for (const r of ['Agenda', 'Pendências', 'Clientes', 'Caixa das vans']) expect(within(barra).getByRole('link', { name: new RegExp(r) })).toBeInTheDocument()
    expect(within(barra).getByRole('link', { name: /Clientes/ })).toHaveAttribute('aria-current', 'page')
    await userEvent.click(within(barra).getByRole('button', { name: /Mais/ }))
    const mais = screen.getByRole('navigation', { name: 'Mais telas' })
    for (const g of ['Financeiro', 'Equipe', 'Configurações']) expect(within(mais).getByRole('region', { name: g })).toBeInTheDocument()
    expect(within(mais).getByRole('link', { name: 'Relatórios' })).toHaveAttribute('href', '/admin/relatorios')
    expect(within(mais).getByRole('link', { name: 'Cartão e banco' })).toHaveAttribute('href', '/admin/contabilidade')
  })
  it('E-mail fica no cabeçalho', () => {
    abrir()
    expect(screen.getByRole('link', { name: /^E-mail/ })).toHaveAttribute('href', '/admin/email')
  })
})
