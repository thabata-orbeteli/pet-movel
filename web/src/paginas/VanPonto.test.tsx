import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import * as dados from '../dados/ponto'
import { Fila, armazemMemoria } from '../lib/fila'
import VanPonto from './VanPonto'

vi.mock('../dados/ponto')
const d = vi.mocked(dados)
let fila: Fila
vi.mock('../lib/fila', async (original) => ({ ...(await original<typeof import('../lib/fila')>()), filaDaVan: () => fila }))

beforeEach(() => {
  vi.resetAllMocks()
  fila = new Fila({
    armazem: armazemMemoria(), enviar: async () => { throw new TypeError('Failed to fetch') },
    renovarSessao: async () => true, usuarioAtual: async () => 'u1',
  })
})

describe('Ponto na van', () => {
  it('quem está na escala já vem escolhido; quatro botões grandes; toque sem sinal fica "a enviar"', async () => {
    const u = userEvent.setup()
    d.carregarPonto.mockResolvedValue({
      pessoas: [{ id: 'b', nome: 'José Bispo', na_escala: true }, { id: 'x', nome: 'Outro', na_escala: false }], hoje: {},
    })
    render(<VanPonto />)
    expect(await screen.findByRole('heading', { name: 'Ponto do José Bispo' })).toBeInTheDocument()
    expect(screen.getAllByRole('button', { name: /Entrada|Saí para o almoço|Voltei do almoço|Saída/ })).toHaveLength(4)
    // a van só toca: hora digitada é só na tela do Carlos (R42)
    expect(document.querySelector('input[type="time"], input[type="datetime-local"]')).toBeNull()
    await u.click(screen.getByRole('button', { name: /^Entrada/ }))
    await waitFor(() => expect(screen.getByRole('button', { name: /^Entrada/ })).toHaveTextContent(/\d{2}:\d{2} · a enviar/))
    expect(screen.getByRole('button', { name: /^Entrada/ })).toBeDisabled()
    const [a] = await fila.listar()
    expect(a.args).toMatchObject({ p_id: a.id, p_prestador: 'b', p_tipo: 'entrada', p_hora_celular: a.hora })
    expect(within(screen.getByRole('region', { name: 'Trabalhado hoje' })).getByText(/Trabalhado hoje até agora/)).toBeInTheDocument()
  })

  it('mostra o trabalhado com o almoço marcado e nenhum valor em dinheiro', async () => {
    d.carregarPonto.mockResolvedValue({
      pessoas: [{ id: 'b', nome: 'José Bispo', na_escala: true }],
      hoje: { b: { entrada: '2026-12-01T08:00:00-03:00', saida_almoco: '2026-12-01T12:00:00-03:00', volta_almoco: '2026-12-01T12:40:00-03:00', saida: '2026-12-01T17:00:00-03:00' } },
    })
    const { container } = render(<VanPonto />)
    const r = within(await screen.findByRole('region', { name: 'Trabalhado hoje' }))
    expect(r.getByText('8h 20min')).toBeInTheDocument()
    expect(r.getByText('Almoço de 40 min')).toBeInTheDocument()
    expect(container.textContent).not.toMatch(/R\$/)
  })

  it('meio expediente (Thábata 23/12): só entrada e saída, sem desconto de almoço', async () => {
    d.carregarPonto.mockResolvedValue({
      pessoas: [{ id: 'b', nome: 'José Bispo', na_escala: true }], meio: true,
      hoje: { b: { entrada: '2026-12-24T08:00:00-03:00', saida_almoco: null, volta_almoco: null, saida: '2026-12-24T13:00:00-03:00' } },
    })
    render(<VanPonto />)
    expect(await screen.findByText('5h 00min')).toBeInTheDocument()
    expect(screen.getAllByRole('button', { name: /Entrada|almoço|Saída/ }).map((b) => b.textContent)).toEqual(['Entrada08:00', 'Saída13:00'])
    expect(screen.getByText(/Hoje é meio expediente/)).toBeInTheDocument()
  })

  it('escolher quem não está na escala avisa que o Carlos será avisado', async () => {
    const u = userEvent.setup()
    d.carregarPonto.mockResolvedValue({
      pessoas: [{ id: 'b', nome: 'José Bispo', na_escala: true }, { id: 'x', nome: 'Outro', na_escala: false }], hoje: {},
    })
    render(<VanPonto />)
    await u.click(await screen.findByRole('combobox', { name: 'Quem está marcando' }))
    await u.click(screen.getByRole('option', { name: /Outro/ }))
    expect(screen.getByText('Não está na escala desta van hoje: o Carlos vai ser avisado.')).toBeInTheDocument()
  })
})

describe('Ponto sem sinal (R34)', () => {
  it('os quatro botões funcionam com as pessoas guardadas', async () => {
    const u = userEvent.setup()
    d.carregarPonto.mockResolvedValue({ pessoas: [{ id: 'b', nome: 'José Bispo', na_escala: true }], hoje: {}, semSinal: true })
    render(<VanPonto />)
    expect(await screen.findByText(/Sem sinal · as marcações ficam guardadas/)).toBeInTheDocument()
    await u.click(screen.getByRole('button', { name: /^Entrada/ }))
    await waitFor(() => expect(screen.getByRole('button', { name: /^Entrada/ })).toHaveTextContent(/a enviar/))
  })
})
