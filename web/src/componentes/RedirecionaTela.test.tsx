import { render, screen } from '@testing-library/react'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router'
import { describe, expect, it, vi } from 'vitest'
import Relatorios from '../paginas/Relatorios'
import RedirecionaTela from './RedirecionaTela'

vi.mock('../dados/relatorios')

function Aqui() {
  const { pathname, search } = useLocation()
  return <p>{pathname + search}</p>
}
const abrir = (url: string) => render(
  <MemoryRouter initialEntries={[url]}>
    <Routes>
      <Route path="/admin/fechamento" element={<RedirecionaTela para="/admin/cobrar" />} />
      <Route path="/admin/cobrancas" element={<RedirecionaTela para="/admin/cobrar" mais={{ enviar: '1' }} />} />
      <Route path="/admin/giro" element={<RedirecionaTela para="/admin/metas" mais={{ aba: 'giro' }} />} />
      <Route path="/admin/relatorios" element={<Relatorios />} />
      <Route path="*" element={<Aqui />} />
    </Routes>
  </MemoryRouter>,
)

describe('Endereços antigos levam para a tela nova com os mesmos parâmetros (U87)', () => {
  it.each([
    ['/admin/fechamento', '/admin/cobrar'],
    ['/admin/fechamento?mes=2026-11', '/admin/cobrar?mes=2026-11'],
    ['/admin/cobrancas?mes=2026-12&cliente=c1', '/admin/cobrar?mes=2026-12&cliente=c1&enviar=1'],
    ['/admin/giro?mes=2026-11', '/admin/metas?mes=2026-11&aba=giro'],
    ['/admin/relatorios?mes=2026-11&aba=andamento', '/admin/metas?mes=2026-11&aba=andamento'],
    ['/admin/relatorios?aba=previsao', '/admin/metas?aba=andamento'],
    ['/admin/relatorios?aba=proximo', '/admin/metas?aba=proximo'],
  ])('%s → %s', (de, para) => {
    abrir(de)
    expect(screen.getByText(para)).toBeInTheDocument()
  })
})
