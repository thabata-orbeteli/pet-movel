import { fireEvent, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import * as dados from '../dados/despesas'
import * as contas from '../dados/contasPagar'
import * as parcerias from '../dados/parcerias'
import * as planilha from '../lib/planilha'
import * as caixa from '../dados/caixa'
import * as cartao from '../dados/faturaCartao'
import * as acerto from '../dados/acerto'
import { montarEnvio, type FormLancamento } from '../lib/despesas'
import Despesas from './Despesas'

vi.mock('../dados/despesas')
vi.mock('../dados/contasPagar')
vi.mock('../dados/parcerias')
const pa = vi.mocked(parcerias)
vi.mock('../dados/caixa')
vi.mock('../dados/acerto')
vi.mock('../dados/faturaCartao')
vi.mock('../lib/planilha', async (orig) => ({ ...(await orig<typeof planilha>()), baixarPlanilha: vi.fn() }))
const d = vi.mocked(dados)
const cp = vi.mocked(contas)

const VANS = [
  { id: 'v1', nome: 'Van 1', ativa: true },
  { id: 'v2', nome: 'Van 2', ativa: true },
  { id: 'v3', nome: 'Van 3', ativa: true },
]
const CATEGORIAS = [
  { id: 'c1', nome: 'Contador', codigo: null, uso: 'mes', ativa: true },
  { id: 'c2', nome: 'Gasolina', codigo: null, uso: 'van', ativa: true },
  { id: 'das', nome: 'DAS', codigo: 'das', uso: 'mes', ativa: true },
]
function mes(fechado = false): dados.DespesasDoMes {
  return {
    vans: VANS, categorias: CATEGORIAS, fechado,
    lancamentos: [
      { id: 'l1', data: '2026-12-05', tipo: 'despesa', categoria_id: 'c1', descricao: 'Escritório X', valor: 100, divisao: 'todas',
        parcela_numero: null, parcela_total: null, vencimento: '2026-12-20', pago_em: null,
        rateio: [{ van_id: 'v1', valor: 33.34 }, { van_id: 'v2', valor: 33.33 }, { van_id: 'v3', valor: 33.33 }] },
      { id: 'l2', data: '2026-12-10', tipo: 'despesa', categoria_id: 'c1', descricao: 'Notebook', valor: 25, divisao: 'uma',
        parcela_numero: 2, parcela_total: 4, vencimento: null, pago_em: '2026-12-10', rateio: [{ van_id: 'v2', valor: 25 }] },
    ],
    fornecedores: [{ id: 'f1', nome: 'Escritório Contábil', cnpj: null, categoria_id: 'c1', ativo: true, usa_recibo: false, sem_nf_texto: null }],
    gastosCaixa: [{ id: 'g1', data: '2026-12-02', van_id: 'v1', categoria_id: 'c2', descricao: 'Posto', valor: 50 }],
  }
}

beforeEach(() => {
  vi.resetAllMocks()
  vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-03T15:00:00Z') })
  d.carregarDespesas.mockResolvedValue(mes())
  vi.mocked(cartao).listarParcelasFuturas.mockResolvedValue([])
  d.salvarLancamento.mockResolvedValue('novo')
  d.apagarLancamento.mockResolvedValue(1)
  d.definirFaturamentoReferencia.mockResolvedValue()
  pa.listarParceiros.mockResolvedValue([{ id: 'p1', nome: 'Petlove', ativo: true, tipo: 'comissao' }])
  pa.definirReceitaParceria.mockResolvedValue()
})
afterEach(() => { vi.useRealTimers() })

const abrir = () => render(<MemoryRouter><Despesas /></MemoryRouter>)

async function preencher(u: ReturnType<typeof userEvent.setup>, categoria: string, valor: string) {
  await u.click(await screen.findByRole('button', { name: '+ Nova despesa' }))
  const f = within(screen.getByRole('group', { name: 'Novo lançamento' }))
  await u.click(f.getByLabelText(/Categoria/))
  await u.click(screen.getByRole('option', { name: categoria }))
  await u.type(f.getByLabelText('Valor'), valor)
  return f
}

describe('Despesas do mês (T72)', () => {
  it('conta do sócio (convênio) em bloco próprio, fora do total de Boleto; a que o sócio paga continua, com etiqueta (Tata 30/12)', async () => {
    const base = mes()
    const [l1, l2] = base.lancamentos
    d.carregarDespesas.mockResolvedValue({ ...base, socios: [{ id: 's1', nome: 'Ana Souza', ativo: true }], lancamentos: [
      l1, { ...l2, acerto: 'socio_paga', acerto_socio_id: 's1' },
      { ...l1, id: 'l3', descricao: 'Convênio', valor: 70, acerto: 'do_socio', acerto_socio_id: 's1' }] })
    abrir()
    const socio = within(await screen.findByRole('region', { name: 'Contas do sócio' }))
    expect(socio.getByRole('heading', { name: 'Contas de Ana' })).toBeInTheDocument()
    expect(socio.getByText('Convênio')).toBeInTheDocument()
    const boleto = within(screen.getByRole('region', { name: 'Boleto' }))
    expect(boleto.queryByText('Convênio')).not.toBeInTheDocument()
    // conta da empresa que o sócio paga: caixa própria, com o total dela
    const paga = within(screen.getByRole('region', { name: 'O sócio paga' }))
    expect(paga.getByRole('heading', { name: 'Ana paga' })).toBeInTheDocument()
    expect(paga.getByText(l2.descricao!)).toBeInTheDocument()
    expect(boleto.queryByText(l2.descricao!)).not.toBeInTheDocument()
  })

  it('Pix a um prestador para pagar a conta: só quem emite nota, soma na nota dele e aparece na linha (Tata 02/01)', async () => {
    const u = userEvent.setup()
    const base = mes()
    d.carregarDespesas.mockResolvedValue({ ...base, lancamentos: [{ ...base.lancamentos[0], prestador_nota_id: 'pr1' }],
      prestadores: [{ id: 'pr1', nome: 'José Bispo', ativo: true, emite_nf: true }, { id: 'pr2', nome: 'Sem Nota', ativo: true, emite_nf: false }] })
    abrir()
    expect(await screen.findByText('Na nota de José Bispo')).toBeInTheDocument()
    const f = await preencher(u, 'Contador', '40')
    await u.click(f.getByLabelText(/Pix para qual prestador/))
    expect(screen.queryByRole('option', { name: 'Sem Nota' })).not.toBeInTheDocument()
    await u.click(screen.getByRole('option', { name: 'José Bispo' }))
    await u.click(f.getByRole('button', { name: 'Salvar' }))
    expect(d.definirPrestadorNota).toHaveBeenCalledWith('novo', 'pr1')
  })

  it('nova despesa marcada como paga pelo sócio', async () => {
    const u = userEvent.setup()
    d.carregarDespesas.mockResolvedValue({ ...mes(), socios: [{ id: 's1', nome: 'Ana Souza', ativo: true }] })
    abrir()
    const f = await preencher(u, 'Contador', '40')
    await u.selectOptions(f.getByLabelText(/Quem paga e de quem é/), 'Ana paga, conta da empresa')
    await u.click(f.getByRole('button', { name: 'Salvar' }))
    expect(vi.mocked(acerto).definirAcerto).toHaveBeenCalledWith('novo', 'socio_paga', 's1')
  })

  it('lista com parcela "2/4", valor por van, o bloco do caixa e o link do Resultado do mês', async () => {
    abrir()
    const l = within(await screen.findByRole('region', { name: 'Boleto' }))
    expect(d.carregarDespesas).toHaveBeenCalledWith('2026-12-01')
    const linha = l.getByText('Notebook').closest('tr')!
    expect(within(linha).getByText('2/4')).toBeInTheDocument()
    expect(within(linha).getAllByText('R$ 25,00')).toHaveLength(2)
    expect(within(l.getByText('Escritório X').closest('tr')!).getByText('R$ 33,34')).toBeInTheDocument()
    const caixa = within(screen.getByRole('region', { name: 'Do caixa das vans' }))
    expect(caixa.getByText('Posto')).toBeInTheDocument()
    expect(caixa.getByRole('link', { name: 'Ver Caixa das vans' })).toHaveAttribute('href', '/admin/caixas')
    // U86: o total por van fica só no Resultado do mês
    expect(screen.getByRole('link', { name: 'Relatórios › Resultado' })).toHaveAttribute('href', '/admin/relatorios?mes=2026-12&aba=resultados')
  })

  it('separa as cadastradas no app das compras do cartão, cada bloco com o seu total (Tata 30/12)', async () => {
    const m = mes()
    const compra = { ...m.lancamentos[1], parcela_numero: null, parcela_total: null, fatura_cartao_id: 'fc1' }
    d.carregarDespesas.mockResolvedValue({ ...m, lancamentos: [...m.lancamentos,
      { ...compra, id: 'k1', descricao: 'POSTO', valor: 80.1 }, { ...compra, id: 'k2', descricao: 'ESTORNO', valor: -10 }] })
    abrir()
    const nossas = within(await screen.findByRole('region', { name: 'Boleto' }))
    const cartao = within(screen.getByRole('region', { name: 'Do cartão' }))
    expect(nossas.getByText('R$ 125,00')).toBeInTheDocument()
    expect(nossas.queryByText('POSTO')).not.toBeInTheDocument()
    expect(cartao.getByText('R$ 70,10')).toBeInTheDocument()
    expect(cartao.getByText('POSTO')).toBeInTheDocument()
    expect(cartao.queryByText('Notebook')).not.toBeInTheDocument()
    // um botão de planilha só, com tudo
    expect(screen.getAllByRole('button', { name: 'Baixar planilha: Despesas' })).toHaveLength(1)
  })

  it('uma busca filtra os três blocos, com a contagem e a soma do que achou (Tata 30/12)', async () => {
    const u = userEvent.setup({ advanceTimers: vi.advanceTimersByTime })
    abrir()
    await u.type(await screen.findByRole('searchbox', { name: 'Buscar despesa' }), 'NOTEBOOK')
    const boleto = within(screen.getByRole('region', { name: 'Boleto' }))
    const caixa = within(screen.getByRole('region', { name: 'Do caixa das vans' }))
    expect(boleto.getByText('Notebook')).toBeInTheDocument()
    expect(boleto.queryByText('Escritório X')).not.toBeInTheDocument()
    expect(boleto.getByText('1 de 2')).toBeInTheDocument()
    expect(caixa.getByText('Nada encontrado neste bloco.')).toBeInTheDocument()
    await u.clear(screen.getByRole('searchbox', { name: 'Buscar despesa' }))
    await u.type(screen.getByRole('searchbox', { name: 'Buscar despesa' }), '50,00')
    expect(caixa.getByText('Posto')).toBeInTheDocument()
    expect(boleto.getByText('Nada encontrado neste bloco.')).toBeInTheDocument()
    // a planilha continua à mão mesmo sem nada encontrado
    expect(screen.getByRole('button', { name: 'Baixar planilha: Despesas' })).toBeInTheDocument()
  })

  it('mês sem fatura importada mostra as parcelas já conhecidas do cartão, só para consulta (Tata 30/12)', async () => {
    const parcela = (mes: string, n: number) => ({ mes, vencimento: mes.slice(0, 8) + '15', descricao: 'PTD 01 DE 03', parcela: `${n}/3`,
      valor: 80, fornecedor_id: 'f1', cartao_id: 'k', compra: { data: '2026-10-20', categoria_id: 'c1', nf: '77',
        rateio: [{ van_id: 'v1', valor: 80 }], descricao: `PTD 0${n} DE 03` } })
    vi.mocked(cartao).listarParcelasFuturas.mockResolvedValue([parcela('2026-12-01', 2), parcela('2027-01-01', 3)])
    abrir()
    const c = within(await screen.findByRole('region', { name: 'Do cartão' }))
    const linha = within((await c.findByText('PTD 02 DE 03')).closest('tr')!)
    expect(linha.getByText('2/3')).toBeInTheDocument()
    expect(linha.getByText('Contador')).toBeInTheDocument()
    expect(linha.getByText('prevista')).toBeInTheDocument()
    expect(linha.queryByRole('button')).not.toBeInTheDocument()
    // só a do mês aberto, e o total avisa que é previsto
    expect(c.queryByText('PTD 03 DE 03')).not.toBeInTheDocument()
    expect(c.getByText('previsto')).toBeInTheDocument()
  })

  it('"Baixar planilha" baixa lançamentos e caixa com o nome e o mês (T78)', async () => {
    const u = userEvent.setup({ advanceTimers: vi.advanceTimersByTime })
    abrir()
    await u.click(await screen.findByRole('button', { name: 'Baixar planilha: Despesas' }))
    const [arquivo, abas] = vi.mocked(planilha.baixarPlanilha).mock.calls[0]
    expect(arquivo).toBe('Despesas dezembro de 2026.xlsx')
    expect(abas.map((a) => a.nome)).toEqual(['Lançamentos', 'Do caixa das vans'])
    const notebook = abas[0].linhas.find((l) => l[2] === 'Notebook')!
    expect(notebook[3]).toBe('2/4')
    expect(abas[1].linhas.some((l) => l[3] === 'Posto')).toBe(true)
  })

  it('a categoria só do caixa da van não aparece na lista', async () => {
    const u = userEvent.setup()
    abrir()
    await u.click(await screen.findByRole('button', { name: '+ Nova despesa' }))
    await u.click(within(screen.getByRole('group', { name: 'Novo lançamento' })).getByLabelText(/Categoria/))
    expect(screen.queryByRole('option', { name: 'Gasolina' })).not.toBeInTheDocument()
  })

  it('todas as vans: manda a divisão sem vans', async () => {
    const u = userEvent.setup()
    abrir()
    const f = await preencher(u, 'Contador', '90')
    await u.click(f.getByRole('button', { name: 'Salvar' }))
    expect(d.salvarLancamento).toHaveBeenCalledWith(expect.objectContaining({
      p_mes: '2026-12-01', p_data: '2026-12-03', p_categoria: 'c1', p_valor: 90, p_divisao: 'todas', p_vans: null, p_valores: null,
      p_tipo: 'despesa', p_parcelas: 1,
    }))
    expect(d.carregarDespesas).toHaveBeenCalledTimes(2)
  })

  it('com vencimento e sem "paga em": grava o pagamento depois do lançamento (U23)', async () => {
    const u = userEvent.setup()
    abrir()
    expect(await screen.findByText('a pagar · vence 20/12')).toBeInTheDocument()
    const f = await preencher(u, 'Contador', '90')
    fireEvent.change(f.getByLabelText('Vencimento (opcional)'), { target: { value: '2026-12-15' } })
    await u.type(f.getByLabelText('Número da NF (opcional)'), '77')
    await u.click(f.getByRole('button', { name: 'Salvar' }))
    expect(cp.definirPagamento).toHaveBeenCalledWith('novo', {
      vencimento: '2026-12-15', pagoEm: null, forma: null, fornecedor: null, nf: '77',
    })
  })

  it('sem nada de pagamento não chama definirPagamento', async () => {
    const u = userEvent.setup()
    abrir()
    const f = await preencher(u, 'Contador', '90')
    await u.click(f.getByRole('button', { name: 'Salvar' }))
    expect(d.salvarLancamento).toHaveBeenCalled()
    expect(cp.definirPagamento).not.toHaveBeenCalled()
  })

  it('uma van e duas vans: manda as vans escolhidas', async () => {
    const u = userEvent.setup()
    abrir()
    const f = await preencher(u, 'Contador', '40')
    await u.click(f.getByRole('combobox', { name: 'Divisão' }))
    await u.click(await screen.findByRole('option', { name: 'Duas vans igualmente' }))
    await u.click(f.getByRole('button', { name: 'Salvar' }))
    expect(f.getByRole('alert')).toHaveTextContent('Escolha as duas vans')
    await u.click(f.getByLabelText('Primeira van'))
    await u.click(screen.getByRole('option', { name: 'Van 1' }))
    await u.click(f.getByLabelText('Segunda van'))
    await u.click(screen.getByRole('option', { name: 'Van 3' }))
    await u.click(f.getByRole('button', { name: 'Salvar' }))
    expect(d.salvarLancamento).toHaveBeenLastCalledWith(expect.objectContaining({ p_divisao: 'duas', p_vans: ['v1', 'v3'] }))
  })

  it('valor por van que não soma mostra o erro e não salva; somando, manda vans e valores; parcelas vão junto', async () => {
    const u = userEvent.setup()
    abrir()
    const f = await preencher(u, 'Contador', '100')
    await u.click(f.getByRole('combobox', { name: 'Divisão' }))
    await u.click(await screen.findByRole('option', { name: 'Valor por van' }))
    await u.type(f.getByLabelText('Valor da Van 1'), '60')
    await u.type(f.getByLabelText('Valor da Van 2'), '30')
    await u.click(f.getByRole('button', { name: 'Salvar' }))
    expect(f.getByRole('alert')).toHaveTextContent('Os valores por van somam R$ 90,00, diferente do total R$ 100,00')
    expect(d.salvarLancamento).not.toHaveBeenCalled()
    await u.type(f.getByLabelText('Valor da Van 3'), '10')
    await u.clear(f.getByLabelText('Parcelas'))
    await u.type(f.getByLabelText('Parcelas'), '4')
    await u.click(f.getByRole('button', { name: 'Salvar' }))
    expect(d.salvarLancamento).toHaveBeenCalledWith(expect.objectContaining({
      p_divisao: 'por_van', p_vans: ['v1', 'v2', 'v3'], p_valores: [60, 30, 10], p_parcelas: 4,
    }))
  })

  it('DAS: sem faturamento anterior o banco pede a referência; grava a de cada van e lança', async () => {
    const u = userEvent.setup()
    d.salvarLancamento.mockRejectedValueOnce(new Error('Digite o faturamento de referência de cada van'))
    abrir()
    const f = await preencher(u, 'DAS', '600')
    expect(f.queryByLabelText('Parcelas')).not.toBeInTheDocument()
    await u.click(f.getByRole('button', { name: 'Salvar' }))
    const q = within(await f.findByRole('group', { name: 'Faturamento de referência' }))
    await u.type(q.getByLabelText('Faturamento da Van 1'), '5000')
    await u.type(q.getByLabelText('Faturamento da Van 2'), '3000')
    await u.type(q.getByLabelText('Faturamento da Van 3'), '2000')
    await u.click(f.getByRole('button', { name: 'Salvar referência e lançar' }))
    expect(d.definirFaturamentoReferencia).toHaveBeenCalledWith('2026-12-01', 'v1', 5000)
    expect(d.definirFaturamentoReferencia).toHaveBeenCalledWith('2026-12-01', 'v3', 2000)
    expect(d.salvarLancamento).toHaveBeenLastCalledWith(expect.objectContaining({ p_categoria: 'das', p_valor: 600, p_parcelas: 1 }))
    expect(d.salvarLancamento).toHaveBeenCalledTimes(2)
  })

  it('receita não aparece em Despesas e o formulário não pergunta o tipo (Tata 23/12)', async () => {
    const m = mes()
    m.lancamentos.push({ ...m.lancamentos[0], id: 'r1', tipo: 'receita', categoria_id: null, descricao: 'Reembolso Adriano' })
    d.carregarDespesas.mockResolvedValue(m)
    const u = userEvent.setup()
    abrir()
    await u.click(await screen.findByRole('button', { name: '+ Nova despesa' }))
    expect(screen.queryByText('Reembolso Adriano')).not.toBeInTheDocument()
    expect(screen.queryByRole('combobox', { name: 'Tipo' })).not.toBeInTheDocument()
  })

  it('apagar com motivo opcional; parcela pode apagar as seguintes', async () => {
    const u = userEvent.setup()
    abrir()
    await u.click(await screen.findByRole('button', { name: 'Apagar Notebook 10/12' }))
    const a = within(screen.getByRole('group', { name: 'Apagar Notebook' }))
    await u.type(a.getByLabelText('Motivo (opcional)'), 'cancelei a compra')
    await u.click(a.getByLabelText('Apagar esta e as seguintes'))
    await u.click(a.getByRole('button', { name: 'Apagar' }))
    expect(d.apagarLancamento).toHaveBeenCalledWith('l2', 'cancelei a compra', true)
  })

  it('mês fechado mostra só leitura', async () => {
    d.carregarDespesas.mockResolvedValue(mes(true))
    abrir()
    expect(await screen.findByText(/Mês fechado: só leitura/)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: '+ Nova despesa' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /^Apagar/ })).not.toBeInTheDocument()
  })

  it('montarEnvio: valor por van confere ao centavo', () => {
    const f: FormLancamento = {
      tipo: 'despesa', data: '2026-12-01', categoria: 'c1', descricao: '', valor: 0.3, divisao: 'por_van',
      vans: [null, null], valoresPorVan: { v1: 0.1, v2: 0.2, v3: null }, parcelas: 1,
    }
    expect(montarEnvio(f, '2026-12-01')).toMatchObject({ p_vans: ['v1', 'v2'], p_valores: [0.1, 0.2] })
  })
})

describe('Despesas: editar, NF e gastos do caixa (Thábata 19/12)', () => {
  it('editar abre o lançamento preenchido e salva só ele, com o pagamento', async () => {
    d.salvarLancamento.mockResolvedValue('l1')
    const u = userEvent.setup()
    abrir()
    await u.click(await screen.findByRole('button', { name: 'Editar Escritório X 05/12' }))
    const f = within(screen.getByRole('group', { name: 'Editar lançamento' }))
    expect(f.getByLabelText('Descrição')).toHaveValue('Escritório X')
    expect(f.getByLabelText('Vencimento (opcional)')).toHaveValue('2026-12-20')
    expect(f.queryByLabelText('Parcelas')).not.toBeInTheDocument()
    await u.clear(f.getByLabelText('Descrição'))
    await u.type(f.getByLabelText('Descrição'), 'Escritório Y')
    await u.type(f.getByLabelText('Número da NF (opcional)'), '123')
    await u.click(f.getByRole('button', { name: 'Salvar alterações' }))
    expect(d.salvarLancamento).toHaveBeenCalledWith(expect.objectContaining({
      p_descricao: 'Escritório Y', p_mes: '2026-12-01', p_valor: 100, p_divisao: 'todas', p_parcelas: 1,
    }), 'l1')
    expect(cp.definirPagamento).toHaveBeenCalledWith('l1', {
      vencimento: '2026-12-20', pagoEm: null, forma: null, fornecedor: null, nf: '123',
    })
  })

  it('parcela: avisa que a mudança vale só para ela e manda a van escolhida', async () => {
    const u = userEvent.setup()
    abrir()
    await u.click(await screen.findByRole('button', { name: 'Editar Notebook 10/12' }))
    const f = within(screen.getByRole('group', { name: 'Editar lançamento' }))
    expect(f.getByText('Parcela 2/4: a mudança vale só para esta parcela.')).toBeInTheDocument()
    await u.click(f.getByRole('button', { name: 'Salvar alterações' }))
    expect(d.salvarLancamento).toHaveBeenCalledWith(expect.objectContaining({ p_divisao: 'uma', p_vans: ['v2'], p_parcelas: 1 }), 'l2')
  })

  it('fornecedor que não emite NF: a despesa mostra o texto dele e não pede NF', async () => {
    const m = mes()
    m.fornecedores.push({ id: 'f2', nome: 'Caixa', cnpj: null, categoria_id: null, ativo: true, usa_recibo: true, sem_nf_texto: 'NF-caixa' })
    m.lancamentos.push({ id: 'l3', data: '2026-12-08', tipo: 'despesa', categoria_id: 'c1', descricao: 'Tarifa', valor: 10,
      divisao: 'todas', parcela_numero: null, parcela_total: null, vencimento: null, pago_em: '2026-12-08', fornecedor_id: 'f2',
      rateio: [{ van_id: 'v1', valor: 10 }] })
    d.carregarDespesas.mockResolvedValue(m)
    const u = userEvent.setup()
    abrir()
    const linha = within((await screen.findByText('Tarifa')).closest('tr')!)
    expect(linha.getByText('NF-caixa')).toBeInTheDocument()
    expect(linha.getByText('Caixa')).toBeInTheDocument()
    // despesa paga sem NF e sem fornecedor "sem NF" fica marcada
    expect(within(screen.getByText('Notebook').closest('tr')!).getByText('sem NF')).toBeInTheDocument()
    await u.click(linha.getByRole('button', { name: 'Editar Tarifa 08/12' }))
    const f = within(screen.getByRole('group', { name: 'Editar lançamento' }))
    expect(f.getByText('Este fornecedor não emite NF: sai como "NF-caixa".')).toBeInTheDocument()
    expect(f.queryByLabelText('Número da NF (opcional)')).not.toBeInTheDocument()
  })

  it('gasto do caixa da van: incluir a NF depois', async () => {
    vi.mocked(caixa).notaGastoCaixa.mockResolvedValue()
    const u = userEvent.setup()
    abrir()
    await u.click(await screen.findByRole('button', { name: 'Incluir NF de Posto 02/12' }))
    const g = within(screen.getByRole('group', { name: 'NF de Posto' }))
    await u.type(g.getByLabelText('Número da NF'), ' 4567 ')
    await u.click(g.getByRole('button', { name: 'Salvar NF' }))
    expect(caixa.notaGastoCaixa).toHaveBeenCalledWith('g1', '4567')
    expect(d.carregarDespesas).toHaveBeenCalledTimes(2)
  })

  it('compra da fatura do cartão: Editar troca a NF e pode dividir entre fornecedores (Thábata 20/12)', async () => {
    vi.mocked(cartao).editarCompraCartao.mockResolvedValue()
    const m = mes()
    m.lancamentos.push({ id: 'l4', data: '2026-12-08', tipo: 'despesa', categoria_id: 'c1', descricao: 'Compra cartão', valor: 10,
      divisao: 'todas', parcela_numero: null, parcela_total: null, vencimento: '2027-01-15', pago_em: null, fatura_cartao_id: 'fc1',
      rateio: [{ van_id: 'v1', valor: 10 }] })
    d.carregarDespesas.mockResolvedValue(m)
    const u = userEvent.setup()
    abrir()
    const linha = within((await screen.findByText('Compra cartão')).closest('tr')!)
    await u.click(linha.getByRole('button', { name: 'Editar Compra cartão 08/12' }))
    const g = within(screen.getByRole('group', { name: 'Editar compra Compra cartão' }))
    // dividir sem escolher o fornecedor da nova parte: avisa
    await u.click(g.getByRole('button', { name: 'Dividir entre fornecedores' }))
    await u.click(g.getByRole('button', { name: 'Salvar' }))
    expect(g.getByRole('alert')).toHaveTextContent('Escolha o fornecedor de cada parte')
    await u.click(g.getByRole('button', { name: 'Tirar a parte 2' }))
    await u.type(g.getByLabelText('Número da NF'), '99')
    await u.click(g.getByRole('button', { name: 'Salvar' }))
    expect(cartao.editarCompraCartao).toHaveBeenCalledWith('l4', [{ fornecedor_id: null, categoria_id: 'c1', nf: '99', valor: undefined }], null)
    expect(d.carregarDespesas).toHaveBeenCalledTimes(2)
  })
})
