import 'fake-indexeddb/auto'
import { render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import * as dados from '../dados/ponto'
import { LayoutVan } from './Layouts'

vi.mock('../auth/sessao', () => ({ useSessao: () => ({ usuario: { id: 'u1', nome: 'VAN 01', perfil: 'van', van_id: 'v1', empresa_id: 'e1' } }) }))
vi.mock('../dados/ponto', async (original) => ({ ...(await original<typeof import('../dados/ponto')>()), carregarPonto: vi.fn() }))
const carregar = vi.mocked(dados.carregarPonto)

const app = () => render(
  <MemoryRouter initialEntries={['/van']}>
    <Routes>
      <Route element={<LayoutVan />}>
        <Route path="/van" element={<p>Tela Hoje</p>} />
      </Route>
    </Routes>
  </MemoryRouter>,
)

beforeEach(() => carregar.mockReset())

describe('Aba Ponto da van (só com quem recebe por hora na escala de hoje)', () => {
  it('aparece quando o José Bispo está na escala desta van', async () => {
    carregar.mockResolvedValue({ pessoas: [{ id: 'b', nome: 'José Bispo', na_escala: true }], hoje: {} })
    app()
    expect(await screen.findByRole('link', { name: /^Ponto/ })).toBeInTheDocument()
  })

  it('some quando ele não está na escala desta van', async () => {
    carregar.mockResolvedValue({ pessoas: [{ id: 'b', nome: 'José Bispo', na_escala: false }], hoje: {} })
    app()
    await waitFor(() => expect(carregar).toHaveBeenCalled())
    expect(screen.getByRole('link', { name: /^Caixa/ })).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: /^Ponto/ })).toBeNull()
  })

  it('sem saber a escala de hoje (sem sinal, só pessoas de outro dia), mostra para não impedir a marcação', async () => {
    carregar.mockResolvedValue({ pessoas: [{ id: 'b', nome: 'José Bispo', na_escala: false }], hoje: {}, semSinal: true, antigo: true })
    app()
    expect(await screen.findByRole('link', { name: /^Ponto/ })).toBeInTheDocument()
  })
})

describe('mostrarAbaPonto', () => {
  const p = (na_escala: boolean) => ({ id: 'b', nome: 'José Bispo', na_escala })
  it('decide pela escala de hoje; com dados de outro dia, mostra se há quem marque ponto', () => {
    expect(dados.mostrarAbaPonto({ pessoas: [p(true)], hoje: {} }, false)).toBe(true)
    expect(dados.mostrarAbaPonto({ pessoas: [p(false)], hoje: {} }, false)).toBe(false)
    expect(dados.mostrarAbaPonto({ pessoas: [], hoje: {} }, false)).toBe(false)
    expect(dados.mostrarAbaPonto({ pessoas: [p(false)], hoje: {}, semSinal: true, antigo: true }, false)).toBe(true)
    expect(dados.mostrarAbaPonto(null, true)).toBe(true)
  })
})
