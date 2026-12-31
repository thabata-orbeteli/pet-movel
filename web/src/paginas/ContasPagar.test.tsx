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
  m.listarContasFixasPrevistas.mockResolvedValue([])
  m.idsValorVaria.mockResolvedValue(new Set(['cf1']))
  m.listarContasAPagar.mockResolvedValue([
    conta('Luz', '2026-12-05'), conta('Água', '2026-12-11'), conta('Aluguel', '2027-01-10', { conta_fixa_id: 'cf1' }),
  ])
  m.marcarContaPaga.mockResolvedValue()
  mc.listarFaturasAPagar.mockResolvedValue([])
  mc.listarParcelasFuturas.mockResolvedValue([])
  mc.pagarFaturaCartao.mockResolvedValue()
})
afterEach(() => vi.useRealTimers())

/** U113: marca a caixinha da conta e toca em "Pagar" na barra de baixo (sem botão por linha). */
async function pagarSo(u: ReturnType<typeof userEvent.setup>, nome: string) {
  await u.click(screen.getByRole('checkbox', { name: `Escolher ${nome}` }))
  await u.click(screen.getByRole('button', { name: 'Pagar' }))
}

describe('Contas a pagar (U23)', () => {
  it('separa vencidas, desta semana e próximas, com o total do mês', async () => {
    render(<MemoryRouter initialEntries={['/?mes=todas']}><ContasPagar /></MemoryRouter>)
    expect(await screen.findByText('A pagar neste mês: R$ 200,00')).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Vencidas (1)' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Esta semana (1)' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Próximas (1)' })).toBeInTheDocument()
    expect(m.atualizarContasAPagar).toHaveBeenCalled()
  })

  it('marcar como paga pede a forma; conta de valor variável manda o valor', async () => {
    const u = userEvent.setup()
    render(<MemoryRouter initialEntries={['/?mes=todas']}><ContasPagar /></MemoryRouter>)
    await screen.findByText('Aluguel')
    await pagarSo(u, 'Aluguel')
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
    render(<MemoryRouter initialEntries={['/?mes=todas']}><ContasPagar /></MemoryRouter>)
    await screen.findByText('Aluguel')
    await pagarSo(u, 'Aluguel')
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
    render(<MemoryRouter initialEntries={['/?mes=todas']}><ContasPagar /></MemoryRouter>)
    expect(await screen.findByText(/Fatura do cartão/)).toBeInTheDocument()
    expect(screen.getByText('A pagar neste mês: R$ 1.164,80')).toBeInTheDocument()
    await pagarSo(u, 'Fatura do cartão novembro de 2026')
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
    render(<MemoryRouter initialEntries={['/?mes=todas']}><ContasPagar /></MemoryRouter>)
    await screen.findByText('Luz')
    await u.click(screen.getByRole('checkbox', { name: 'Escolher Luz' }))
    await u.click(screen.getByRole('checkbox', { name: 'Escolher Fatura do cartão novembro de 2026' }))
    expect(screen.getByRole('region', { name: 'Pagar as escolhidas' })).toHaveTextContent('2 escolhidas · R$ 1.064,80')
    await u.click(screen.getByRole('button', { name: 'Pagar' }))
    await u.click(screen.getByLabelText(/Forma de pagamento/))
    expect(screen.queryByRole('option', { name: 'Cartão' })).not.toBeInTheDocument()
    await u.click(screen.getByRole('option', { name: 'Pix' }))
    await u.click(screen.getByRole('button', { name: 'Confirmar pagamento' }))
    expect(m.marcarContaPaga).toHaveBeenCalledWith('Luz', '2026-12-09', 'pix', null, null)
    expect(mc.pagarFaturaCartao).toHaveBeenCalledWith('fc1', '2026-12-09', 'pix')
  })
})

describe('Contas a pagar: um caminho só (U113)', () => {
  it('sem botão por linha; vem marcada do Painel (?marcar=) e "Vencem hoje" separado', async () => {
    m.listarContasAPagar.mockResolvedValue([conta('Luz', '2026-12-05'), conta('Internet', '2026-12-09'), conta('Água', '2026-12-11')])
    render(<MemoryRouter initialEntries={['/?mes=todas&marcar=Luz,Internet']}><ContasPagar /></MemoryRouter>)
    await screen.findByText('Água')
    expect(screen.queryByRole('button', { name: 'Marcar como paga' })).not.toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Vencem hoje (1)' })).toBeInTheDocument()
    expect(screen.getByRole('checkbox', { name: 'Escolher Luz' })).toBeChecked()
    expect(screen.getByRole('checkbox', { name: 'Escolher Água' })).not.toBeChecked()
    expect(screen.getByRole('region', { name: 'Pagar as escolhidas' })).toHaveTextContent('2 escolhidas · R$ 200,00')
  })
})

describe('Despesas e contas a pagar numa tela só (item 14)', () => {
  it('a aba "A pagar" mostra as contas; "Lançadas" volta para os lançamentos', async () => {
    const { default: Despesas } = await import('./Despesas')
    const desp = await import('../dados/despesas')
    vi.mocked(desp.carregarDespesas).mockResolvedValue({ vans: [], categorias: [], fechado: false, lancamentos: [], fornecedores: [], gastosCaixa: [] })
    render(<MemoryRouter initialEntries={['/admin/despesas?aba=a-pagar&mes=todas']}><Despesas /></MemoryRouter>)
    expect(screen.getByRole('tab', { name: 'A pagar' })).toHaveAttribute('aria-selected', 'true')
    expect(await screen.findByText('A pagar neste mês: R$ 200,00')).toBeInTheDocument()
    expect(desp.carregarDespesas).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('tab', { name: 'Lançadas' }))
    expect(await screen.findByText('Nenhum lançamento neste mês.')).toBeInTheDocument()
    expect(screen.queryByText(/A pagar neste mês/)).not.toBeInTheDocument()
  })
})

describe('número da aba "A pagar" (Tata 30/12)', () => {
  it('conta só o que está em aberto no mês escolhido; "todas" conta todas', async () => {
    const { default: Despesas } = await import('./Despesas')
    m.listarContasDoMes.mockResolvedValue([])
    mc.listarFaturasCartao.mockResolvedValue([])
    m.listarContasAPagar.mockResolvedValue([
      conta('jan 1', '2027-01-05', { mes: '2027-01-01' }), conta('jan 2', '2027-01-10', { mes: '2027-01-01' }), conta('fev', '2027-02-10', { mes: '2027-02-01' }),
    ])
    mc.listarFaturasAPagar.mockResolvedValue([
      { id: 'fc', mes: '2027-01-01', vencimento: '2027-01-15', total: 9, pago_em: null, forma_pagamento: null, cartao_id: null }])
    const abrir = (mes: string) => render(<MemoryRouter initialEntries={[`/admin/despesas?aba=a-pagar&mes=${mes}`]}><Despesas /></MemoryRouter>)
    const jan = abrir('2027-01')
    expect(await screen.findByRole('tab', { name: /A pagar.*\(3\)/ })).toBeInTheDocument()
    jan.unmount()
    const todas = abrir('todas')
    expect(await screen.findByRole('tab', { name: /A pagar.*\(4\)/ })).toBeInTheDocument()
    todas.unmount()
    abrir('2026-12')
    expect(await screen.findByText('Contas de dezembro de 2026: R$ 0,00')).toBeInTheDocument()
    expect(screen.getByRole('tab', { name: 'A pagar' })).toBeInTheDocument()
  })
})

describe('Contas a pagar por mês (Thábata 19/12)', () => {
  it('"Por mês" mostra as contas do mês, pagas e a pagar, com os totais', async () => {
    m.listarContasDoMes.mockResolvedValue([
      { ...conta('Luz', '2026-12-05'), pago_em: '2026-12-04', forma_pagamento: 'pix', nf: '55' },
      { ...conta('Água', '2026-12-20'), pago_em: null, forma_pagamento: null },
    ])
    mc.listarFaturasCartao.mockResolvedValue([
      { id: 'fc1', mes: '2026-11-01', vencimento: '2026-12-15', total: 300, pago_em: null, forma_pagamento: null, cartao_id: null },
      { id: 'fc2', mes: '2026-12-01', vencimento: '2027-01-15', total: 999, pago_em: null, forma_pagamento: null, cartao_id: null },
    ])
    const u = userEvent.setup()
    render(<MemoryRouter><ContasPagar /></MemoryRouter>)
    // abre em "Por mês", no mês atual (Thábata 20/12)
    expect(await screen.findByText('Contas de dezembro de 2026: R$ 500,00')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Por mês' })).toHaveAttribute('aria-pressed', 'true')
    expect(m.listarContasDoMes).toHaveBeenCalledWith('2026-12-01')
    expect(screen.getByText('Pagas: R$ 100,00 · A pagar: R$ 400,00')).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Já pagas (1)' })).toBeInTheDocument()
    expect(screen.getByText(/paga 04\/12 · Pix · NF 55/)).toBeInTheDocument()
    expect(screen.getByText('Fatura do cartão novembro de 2026')).toBeInTheDocument()
    expect(screen.queryByText('Fatura do cartão dezembro de 2026')).not.toBeInTheDocument()
    await u.click(screen.getByRole('button', { name: 'Próximo mês' }))
    expect(m.listarContasDoMes).toHaveBeenLastCalledWith('2027-01-01')
    await u.click(screen.getByRole('button', { name: 'Todas em aberto' }))
    expect(await screen.findByText('A pagar neste mês: R$ 200,00')).toBeInTheDocument()
  })

  it('fornecedor que não emite NF: pagar mostra o texto dele no lugar do campo', async () => {
    m.listarFornecedores.mockResolvedValue([
      { id: 'f2', nome: 'Caixa', cnpj: null, categoria_id: null, ativo: true, usa_recibo: true, sem_nf_texto: 'NF-caixa' },
    ])
    m.listarContasAPagar.mockResolvedValue([conta('Tarifa', '2026-12-10', { fornecedor_id: 'f2' })])
    const u = userEvent.setup()
    render(<MemoryRouter initialEntries={['/?mes=todas']}><ContasPagar /></MemoryRouter>)
    await screen.findByText('Tarifa')
    await pagarSo(u, 'Tarifa')
    expect(screen.getByText('Este fornecedor não emite NF: sai como "NF-caixa".')).toBeInTheDocument()
    expect(screen.queryByLabelText('Número da NF (opcional)')).not.toBeInTheDocument()
  })

  it('Incluir NF sem pagar grava só a NF (Thábata 20/12)', async () => {
    const u = userEvent.setup()
    m.definirNfDespesa.mockResolvedValue()
    render(<MemoryRouter initialEntries={['/?mes=todas']}><ContasPagar /></MemoryRouter>)
    await screen.findByText('Aluguel')
    await u.click(screen.getByRole('button', { name: 'Incluir NF de Aluguel' }))
    await u.type(screen.getByLabelText('Número da NF'), '987')
    await u.click(screen.getByRole('button', { name: 'Salvar NF' }))
    expect(m.definirNfDespesa).toHaveBeenCalledWith('Aluguel', '987')
    expect(m.marcarContaPaga).not.toHaveBeenCalled()
  })

  it('parcelas do cartão das próximas faturas aparecem por mês, só para consulta (Thábata 20/12)', async () => {
    mc.listarParcelasFuturas.mockResolvedValue([
      { mes: '2027-01-01', vencimento: '2027-01-15', descricao: 'PTD AUTO PECAS 03 DE 05', parcela: '4/5', valor: 100, fornecedor_id: null, cartao_id: 'c1' },
      { mes: '2027-02-01', vencimento: '2027-02-15', descricao: 'PTD AUTO PECAS 03 DE 05', parcela: '5/5', valor: 100, fornecedor_id: null, cartao_id: 'c1' },
    ])
    render(<MemoryRouter initialEntries={['/?mes=todas']}><ContasPagar /></MemoryRouter>)
    expect(await screen.findByRole('heading', { name: 'Parcelas do cartão nas próximas faturas (2)' })).toBeInTheDocument()
    expect(screen.getByText('Fatura de janeiro de 2027:')).toBeInTheDocument()
    expect(screen.getByText('parcela 4/5')).toBeInTheDocument()
    // não entram no total a pagar deste mês
    expect(screen.getByText('A pagar neste mês: R$ 200,00')).toBeInTheDocument()
  })

  it('mês mais à frente mostra as contas fixas previstas e o total com elas e o cartão (Tata 31/12)', async () => {
    m.listarContasDoMes.mockResolvedValue([])
    mc.listarFaturasCartao.mockResolvedValue([])
    m.listarContasFixasPrevistas.mockResolvedValue([{ id: 'cf1', vencimento: '2027-02-10', valor: 500, descricao: 'Contador', fornecedor_id: null }])
    mc.listarParcelasFuturas.mockResolvedValue([
      { mes: '2027-02-01', vencimento: '2027-02-15', descricao: 'PTD', parcela: '5/5', valor: 100, fornecedor_id: null, cartao_id: 'c1' },
    ])
    render(<MemoryRouter initialEntries={['/?mes=2027-02']}><ContasPagar /></MemoryRouter>)
    expect(await screen.findByRole('heading', { name: 'Contas fixas previstas (1)' })).toBeInTheDocument()
    expect(m.listarContasFixasPrevistas).toHaveBeenCalledWith('2027-02-01')
    expect(screen.getByText('Total com as previstas: R$ 600,00')).toBeInTheDocument()
    expect(screen.queryByRole('checkbox', { name: 'Escolher Contador' })).not.toBeInTheDocument()
  })

  it('avisa quando as contas fixas não puderam ser criadas', async () => {
    m.atualizarContasAPagar.mockRejectedValue(new Error('x'))
    m.listarContasDoMes.mockResolvedValue([])
    mc.listarFaturasCartao.mockResolvedValue([])
    render(<MemoryRouter initialEntries={['/?mes=2027-01']}><ContasPagar /></MemoryRouter>)
    expect(await screen.findByRole('alert')).toHaveTextContent('As contas fixas não puderam ser criadas agora')
  })

  it('Todas em aberto: das contas fixas, só até a do mês seguinte', async () => {
    m.listarContasAPagar.mockResolvedValue([conta('Luz', '2027-01-10', { conta_fixa_id: 'cf2', mes: '2027-01-01' }),
      conta('Aluguel', '2027-03-10', { conta_fixa_id: 'cf1', mes: '2027-03-01' }), conta('Boleto', '2027-03-12', { mes: '2027-03-01' })])
    render(<MemoryRouter initialEntries={['/?mes=todas']}><ContasPagar /></MemoryRouter>)
    expect(await screen.findByText('Luz')).toBeInTheDocument()
    expect(screen.getByText('Boleto')).toBeInTheDocument()
    expect(screen.queryByText('Aluguel')).not.toBeInTheDocument()
  })
})
