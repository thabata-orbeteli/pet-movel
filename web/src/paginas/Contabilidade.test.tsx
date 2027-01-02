import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router'
import { describe, expect, it, vi } from 'vitest'
import Contabilidade from './Contabilidade'

vi.mock('../componentes/AvisosDoAssunto', () => ({ default: () => null }))
vi.mock('./FaturaCartao', () => ({ default: () => <p>tela da fatura</p> }))
vi.mock('./ExtratoBanco', () => ({ default: () => <p>tela do extrato</p> }))

function Aqui() {
  const l = useLocation()
  return <p>{l.pathname + l.search}</p>
}
const abrir = (url: string) => render(<MemoryRouter initialEntries={[url]}><Routes>
  <Route path="/admin/contabilidade" element={<Contabilidade />} /><Route path="*" element={<Aqui />} />
</Routes></MemoryRouter>)

describe('Cartão e banco (Thábata 19/12)', () => {
  it('só cartão e banco: abre na Fatura do cartão e troca de aba (Tata 31/12)', async () => {
    abrir('/admin/contabilidade')
    expect(screen.getByText('tela da fatura')).toBeInTheDocument()
    expect(screen.getAllByRole('tab')).toHaveLength(2)
    await userEvent.setup().click(screen.getByRole('tab', { name: 'Extrato bancário' }))
    expect(screen.getByText('tela do extrato')).toBeInTheDocument()
  })

  it('?aba=contador (aba daqui até 31/12) leva para a tela Contabilidade no mesmo mês', () => {
    abrir('/admin/contabilidade?aba=contador&mes=2026-11')
    expect(screen.getByText('/admin/contador?aba=enviar&mes=2026-11')).toBeInTheDocument()
  })
})
