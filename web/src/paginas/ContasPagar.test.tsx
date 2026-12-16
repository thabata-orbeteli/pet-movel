import { fireEvent, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import * as contas from '../dados/contasPagar'
import * as cartao from '../dados/faturaCartao'
import ContasPagar from './ContasPagar'

vi.mock('../dados/contasPagar')
vi.mock('../dados/despesas')
vi.mock('../dados/faturaCartao')
vi.mock('../dados/cadastros', () => ({
  listarCategoriasGasto: () => Promise.resolve([{ id: 'c1', nome: 'Contador', ordem: 1, ativa: true, uso: 'mes', codigo: null }]),
}))
const m = vi.mocked(contas)
const mc = vi.mocked(cartao)
const conta = (id: string, vencimento: string, extra: Partial<contas.ContaPagar> = {}): contas.ContaPagar => ({
  id, vencimento, valor: 100, descricao: id, categoria_id: 'c1', fornecedor_id: null, conta_fixa_id: null, nf: null,
  mes: '2026-12-01', ...extra,
})

beforeEach(() => {
  vi.resetAllMocks()
  vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-09T15:00:00Z') })
  m.atualizarContasAPagar.mockResolvedValue(0)
  m.listarFornecedores.mockResolvedValue([])
  m.idsValorVaria.mockResolvedValue(new Set(['cf1']))
  m.listarContasAPagar.mockResolvedValue([
    conta('Luz', '2026-12-05'), conta('Água', '2026-12-11'), conta('Aluguel', '2027-01-10', { conta_fixa_id: 'cf1' }),
  ])
  m.marcarContaPaga.mockResolvedValue()
  mc.listarFaturasAPagar.mockResolvedValue([])
  mc.pagarFaturaCartao.mockResolvedValue()
})
afterEach(() => vi.useRealTimers())

describe('Contas a pagar (U23)', () => {
  it('separa vencidas, desta semana e próximas, com o total do mês', async () => {
    render(<MemoryRouter><ContasPagar /></MemoryRouter>)
    expect(await screen.findByText('A pagar neste mês: R$ 200,00')).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Vencidas (1)' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Desta semana (1)' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Próximas (1)' })).toBeInTheDocument()
    expect(m.atualizarContasAPagar).toHaveBeenCalled()
  })

  it('marcar como paga pede a forma; conta de valor variável manda o valor', async () => {
    const u = userEvent.setup()
    render(<MemoryRouter><ContasPagar /></MemoryRouter>)
    await screen.findByText('Aluguel')
    const botoes = screen.getAllByRole('button', { name: 'Marcar como paga' })
    await u.click(botoes[2])
    await u.click(screen.getByRole('button', { name: 'Confirmar pagamento' }))
    expect(screen.getByRole('alert')).toHaveTextContent('Escolha a forma de pagamento')
    await u.click(screen.getByLabelText(/Forma de pagamento/))
    await u.click(screen.getByRole('option', { name: 'Pix' }))
    expect(screen.getByLabelText('Valor pago')).toBeInTheDocument()
    await u.click(screen.getByRole('button', { name: 'Confirmar pagamento' }))
    // sem NF: avisa e não paga no primeiro toque; o segundo paga assim mesmo
    expect(screen.getByRole('status')).toHaveTextContent('Esta conta está sem NF')
    expect(m.marcarContaPaga).not.toHaveBeenCalled()
    await u.click(screen.getByRole('button', { name: 'Pagar sem NF' }))
    expect(m.marcarContaPaga).toHaveBeenCalledWith('Aluguel', '2026-12-09', 'pix', null, 100)
  })

  it('com NF preenchida paga direto, sem aviso', async () => {
    const u = userEvent.setup()
    render(<MemoryRouter><ContasPagar /></MemoryRouter>)
    await screen.findByText('Aluguel')
    await u.click(screen.getAllByRole('button', { name: 'Marcar como paga' })[2])
    await u.click(screen.getByLabelText(/Forma de pagamento/))
    await u.click(screen.getByRole('option', { name: 'Pix' }))
    await u.type(screen.getByLabelText(/Número da NF/), '123')
    await u.click(screen.getByRole('button', { name: 'Confirmar pagamento' }))
    expect(screen.queryByRole('status')).not.toBeInTheDocument()
    expect(m.marcarContaPaga).toHaveBeenCalledWith('Aluguel', '2026-12-09', 'pix', '123', 100)
  })

  it('fatura do cartão entra como uma conta; pagar não oferece cartão e paga a fatura (U24)', async () => {
    mc.listarFaturasAPagar.mockResolvedValue([
      { id: 'fc1', mes: '2026-11-01', vencimento: '2026-12-10', total: 964.8, pago_em: null, forma_pagamento: null, cartao_id: 'k1' },
    ])
    const u = userEvent.setup()
    render(<MemoryRouter><ContasPagar /></MemoryRouter>)
    expect(await screen.findByText(/Fatura do cartão/)).toBeInTheDocument()
    expect(screen.getByText('A pagar neste mês: R$ 1.164,80')).toBeInTheDocument()
    const botoes = screen.getAllByRole('button', { name: 'Marcar como paga' })
    await u.click(botoes[1])
    await u.click(screen.getByLabelText(/Forma de pagamento/))
    expect(screen.queryByRole('option', { name: 'Cartão' })).not.toBeInTheDocument()
    await u.click(screen.getByRole('option', { name: 'Boleto' }))
    expect(screen.queryByLabelText(/Número da NF/)).not.toBeInTheDocument()
    await u.click(screen.getByRole('button', { name: 'Confirmar pagamento' }))
    expect(mc.pagarFaturaCartao).toHaveBeenCalledWith('fc1', '2026-12-09', 'boleto')
    expect(m.marcarContaPaga).not.toHaveBeenCalled()
  })

  it('marca várias como pagas de uma vez, com data e forma uma vez só (Thábata 16/12)', async () => {
    mc.listarFaturasAPagar.mockResolvedValue([
      { id: 'fc1', mes: '2026-11-01', vencimento: '2026-12-10', total: 964.8, pago_em: null, forma_pagamento: null, cartao_id: 'k1' },
    ])
    const u = userEvent.setup()
    render(<MemoryRouter><ContasPagar /></MemoryRouter>)
    await screen.findByText('Luz')
    await u.click(screen.getByRole('checkbox', { name: 'Escolher Luz' }))
    await u.click(screen.getByRole('checkbox', { name: 'Escolher Fatura do cartão novembro de 2026' }))
    await u.click(screen.getByRole('button', { name: 'Marcar as 2 escolhidas como pagas' }))
    await u.click(screen.getByLabelText(/Forma de pagamento/))
    expect(screen.queryByRole('option', { name: 'Cartão' })).not.toBeInTheDocument()
    await u.click(screen.getByRole('option', { name: 'Pix' }))
    await u.click(screen.getByRole('button', { name: 'Confirmar pagamento' }))
    expect(m.marcarContaPaga).toHaveBeenCalledWith('Luz', '2026-12-09', 'pix', null, null)
    expect(mc.pagarFaturaCartao).toHaveBeenCalledWith('fc1', '2026-12-09', 'pix')
  })
})

describe('Despesas e contas a pagar numa tela só (item 14)', () => {
  it('a aba "A pagar" mostra as contas; "Do mês" volta para os lançamentos', async () => {
    const { default: Despesas } = await import('./Despesas')
    const desp = await import('../dados/despesas')
    vi.mocked(desp.carregarDespesas).mockResolvedValue({ vans: [], categorias: [], fechado: false, lancamentos: [], fornecedores: [], gastosCaixa: [] })
    render(<MemoryRouter initialEntries={['/admin/despesas?aba=a-pagar']}><Despesas /></MemoryRouter>)
    expect(screen.getByRole('tab', { name: 'A pagar' })).toHaveAttribute('aria-selected', 'true')
    expect(await screen.findByText('A pagar neste mês: R$ 200,00')).toBeInTheDocument()
    expect(desp.carregarDespesas).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('tab', { name: 'Do mês' }))
    expect(await screen.findByText('Nenhum lançamento neste mês.')).toBeInTheDocument()
    expect(screen.queryByText(/A pagar neste mês/)).not.toBeInTheDocument()
  })
})
