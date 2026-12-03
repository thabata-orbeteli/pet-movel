import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import * as dados from '../dados/caixa'
import CaixasDoDia from './CaixasDoDia'

vi.mock('../dados/caixa')
const d = vi.mocked(dados)

const caixas = (fechado = false): dados.CaixaAdmin[] => [
  {
    vanId: 'v1', vanNome: 'Van 1',
    caixa: {
      id: 'cx1', saldo_inicial: 200, fechado_em: fechado ? '2026-12-03T22:00:00Z' : null,
      saldo_conferido: fechado ? 320 : null, saldo_calculado: fechado ? 330 : null, reposicao: fechado ? 50 : null, observacao: null,
    },
    movimentos: [
      { id: 'm1', tipo: 'gasto', valor: 120, hora: '2026-12-03T11:10:00Z', descricao: 'Gasolina', foto: 'e1/v1/m1.jpg' },
      { id: 'm2', tipo: 'recebimento', valor: 300, hora: '2026-12-03T12:30:00Z', descricao: 'Recebi · fatura · Priscila', foto: null },
      { id: 'm3', tipo: 'vale', valor: 50, hora: '2026-12-03T16:00:00Z', descricao: 'Vale · Larissa', foto: null },
    ],
  },
  { vanId: 'v2', vanNome: 'Van 2', caixa: null, movimentos: [] },
]

beforeEach(() => {
  vi.resetAllMocks()
  d.carregarCaixasDoDia.mockResolvedValue(caixas())
  d.fecharCaixa.mockResolvedValue()
})

describe('Caixas do dia (admin)', () => {
  it('movimentos por van com saldo calculado e foto do cupom', async () => {
    const u = userEvent.setup()
    d.linkFoto.mockResolvedValue('https://exemplo/assinado')
    const abrir = vi.spyOn(window, 'open').mockImplementation(() => null)
    render(<CaixasDoDia />)
    const v1 = within(await screen.findByRole('region', { name: 'Van 1' }))
    expect(v1.getByText('Saldo calculado: R$ 330,00')).toBeInTheDocument()
    expect(v1.getByText(/vales R\$ 50,00/)).toBeInTheDocument()
    await u.click(v1.getByRole('button', { name: 'Ver cupom' }))
    await waitFor(() => expect(abrir).toHaveBeenCalledWith('https://exemplo/assinado', '_blank', 'noopener'))
    expect(d.linkFoto).toHaveBeenCalledWith('e1/v1/m1.jpg')
    expect(within(screen.getByRole('region', { name: 'Van 2' })).getByText('Caixa não aberto neste dia.')).toBeInTheDocument()
  })

  it('conferir e fechar com o dinheiro contado e a reposição', async () => {
    const u = userEvent.setup()
    render(<CaixasDoDia />)
    const v1 = within(await screen.findByRole('region', { name: 'Van 1' }))
    await u.click(v1.getByRole('button', { name: 'Conferir e fechar' }))
    const contado = v1.getByLabelText('Dinheiro contado')
    await u.clear(contado)
    await u.type(contado, '320')
    expect(v1.getByText('Diferença de -R$ 10,00 em relação ao calculado.')).toBeInTheDocument()
    await u.type(v1.getByLabelText('Reposição da emergência'), '50')
    d.carregarCaixasDoDia.mockResolvedValue(caixas(true))
    await u.click(v1.getByRole('button', { name: 'Fechar o caixa do dia' }))
    await waitFor(() => expect(d.fecharCaixa).toHaveBeenCalledWith('cx1', 320, 50, null))
    expect(await v1.findByRole('status')).toHaveTextContent('Fechado · contado R$ 320,00 (diferença de -R$ 10,00) · repôs R$ 50,00')
  })

  it('erro do banco aparece em português', async () => {
    const u = userEvent.setup()
    d.fecharCaixa.mockRejectedValue(new Error('Caixa não encontrado ou já fechado'))
    render(<CaixasDoDia />)
    const v1 = within(await screen.findByRole('region', { name: 'Van 1' }))
    await u.click(v1.getByRole('button', { name: 'Conferir e fechar' }))
    await u.click(v1.getByRole('button', { name: 'Fechar o caixa do dia' }))
    expect(await v1.findByRole('alert')).toHaveTextContent('Caixa não encontrado ou já fechado')
  })
})
