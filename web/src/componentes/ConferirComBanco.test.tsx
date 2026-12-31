import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router'
import { beforeEach, expect, it, vi } from 'vitest'
import * as giro from '../dados/giro'
import * as rel from '../dados/relatorios'
import ConferirComBanco from './ConferirComBanco'

vi.mock('../dados/giro')
vi.mock('../dados/relatorios')

const fluxo = (saldo: number, recebido_antes = 0) => ({ mes: '2026-12-01', saldo, recebido_antes, primeiro_mes: true }) as rel.FluxoCaixa
const fotos = (antes: number | null) => ({ anterior: { saldo_conta: antes }, atual: { saldo_conta: 500, dinheiro_socio_prestadores: 60, dinheiro_socio_caixa: 30, caixa_vans: 10 } }) as giro.GiroEmpresa
const abrir = (f: rel.FluxoCaixa, aoSalvar = () => {}) => render(<MemoryRouter><ConferirComBanco fluxo={f} aoSalvar={aoSalvar} /></MemoryRouter>)

beforeEach(() => {
  vi.resetAllMocks()
  vi.mocked(giro.carregarGiro).mockResolvedValue(fotos(100))
})

it('soma banco e dinheiro, diz quanto falta e lança o valor', async () => {
  const salvou = vi.fn()
  abrir(fluxo(-1000), salvou)
  expect(await screen.findByRole('row', { name: /Deveria ter/ })).toHaveTextContent('− R$ 900,00')
  expect(screen.getByRole('row', { name: /Tem de verdade/ })).toHaveTextContent('R$ 600,00')
  expect(screen.getByText(/Para bater, o valor seria R\$\s1\.500,00/)).toBeInTheDocument()
  await userEvent.type(screen.getByLabelText('Recebido de novembro'), '1500')
  await userEvent.click(screen.getByRole('button', { name: 'Lançar' }))
  expect(rel.definirRecebidoAntes).toHaveBeenCalledWith('2026-12-01', 1500)
  expect(salvou).toHaveBeenCalled()
})

it('bate quando a conta fecha; sem o saldo do banco, pede ele', async () => {
  const { unmount } = abrir(fluxo(500, 1500))
  expect(await screen.findByText('Bate com o banco ✓')).toBeInTheDocument()
  unmount()
  vi.mocked(giro.carregarGiro).mockResolvedValue(fotos(null))
  abrir(fluxo(500))
  expect(await screen.findByRole('link', { name: 'Pôr o saldo no Giro' })).toHaveAttribute('href', '/admin/relatorios?mes=2026-11&aba=dinheiro&ver=giro')
})
