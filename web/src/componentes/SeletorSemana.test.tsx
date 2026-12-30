import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router'
import { describe, expect, it } from 'vitest'
import AbasPrestadores from './AbasPrestadores'
import SeletorSemana, { useSemanaNoEndereco } from './SeletorSemana'

const HOJE = '2026-12-23'
function Tela() {
  const [semana, trocar] = useSemanaNoEndereco(HOJE)
  return <><AbasPrestadores /><SeletorSemana semana={semana} de={semana} ate={semana} hoje={HOJE} onTrocar={trocar} /></>
}
const abrir = (rota: string) => render(<MemoryRouter initialEntries={[rota]}><Tela /></MemoryRouter>)

describe('semana de Prestadores (Thábata 23/12)', () => {
  it('a semana escolhida vai junto nas abas; voltar para hoje limpa o endereço', async () => {
    abrir('/admin/prestadores/escala')
    expect(screen.getByText(/Semana de seg 21\/12/)).toHaveTextContent('(em andamento)')
    await userEvent.click(screen.getByRole('button', { name: 'Semana anterior' }))
    expect(screen.getByRole('link', { name: 'Pagamento semanal' })).toHaveAttribute('href', '/admin/prestadores/pagamento?dia=2026-12-14')
    expect(screen.getByRole('link', { name: 'Escala da semana' })).toHaveAttribute('aria-current', 'page')
    expect(screen.getByRole('link', { name: 'Nota Fiscal' })).toHaveAttribute('href', '/admin/prestadores/nota')
    expect(screen.getByRole('link', { name: 'Reservas de férias' })).toHaveAttribute('href', '/admin/prestadores/reservas')
    await userEvent.click(screen.getByRole('button', { name: 'Esta semana' }))
    expect(screen.getByRole('link', { name: 'Pagamento semanal' })).toHaveAttribute('href', '/admin/prestadores/pagamento')
  })
  it('domingo é da semana seguinte; dia inválido abre a semana de hoje', () => {
    const { unmount } = abrir('/admin/prestadores/ponto?dia=2026-11-29')
    expect(screen.getByText(/Semana de seg 30\/11/)).toBeInTheDocument()
    unmount()
    abrir('/admin/prestadores/ponto?dia=2026-99-99')
    expect(screen.getByText(/Semana de seg 21\/12/)).toBeInTheDocument()
  })
})
