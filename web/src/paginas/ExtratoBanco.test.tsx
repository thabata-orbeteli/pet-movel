import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import * as dados from '../dados/extratoBanco'
import * as rel from '../dados/relatorios'
import type { LinhaExtrato } from '../lib/extratoBanco'
import ExtratoBanco from './ExtratoBanco'

vi.mock('../dados/extratoBanco')
vi.mock('../dados/relatorios')
const m = vi.mocked(dados)

const linha = (x: Partial<LinhaExtrato>): LinhaExtrato => ({
  id: 'l1', data_lancamento: '2026-11-10', data_movimento: '2026-11-10', historico: 'DEB PIX CHAVE', documento: '1',
  valor: -300, saldo: 10, cpf_cnpj: '22222222000122', nome: 'PRESTADOR', tipo: 'outra_saida', nf: null, nf_efetiva: null,
  justificativa: null, rotulo: null, pendente: true, vinculos: [], ...x,
})

beforeEach(() => {
  vi.resetAllMocks()
  vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-11-10T15:00:00Z') })
  m.extratoMeses.mockResolvedValue([{ mes: '2026-10-01', linhas: 5, pendentes: 2 }, { mes: '2026-11-01', linhas: 3, pendentes: 1 }])
  m.extratoMes.mockResolvedValue({
    mes: '2026-11-01',
    linhas: [
      linha({}),
      linha({ id: 'l2', valor: 400, tipo: 'cliente', nome: 'CLIENTE', pendente: false }),
      linha({ id: 'l3', valor: -1000, tipo: 'pro_labore', nome: 'SOCIO', rotulo: 'Pró-Labore', pendente: false }),
      linha({ id: 'l4', valor: -180, tipo: 'cartao', nome: 'CARTOES CAIXA', pendente: false, para_onde: [
        { categoria: 'Vans › Combustível', o_que_foi: null, valor: 100 },
        { categoria: 'Gerador › Combustível', o_que_foi: 'Gasolina do gerador', valor: 80 }] }),
    ],
    sem_ligacao: [
      { tipo: 'semana', id: 's1', data: '2026-11-10', valor: 250, descricao: 'Semana de 03/11/2026', pessoa: 'Fulano', nf: null, pago: true, no_mes: true },
      { tipo: 'lancamento', id: 'd1', data: '2026-11-10', valor: 50, descricao: 'Pilha', pessoa: null, nf: '9', pago: true, no_mes: true },
    ],
    resumo: { entradas: 400, saidas: 1300, clientes: 400, dinheiro_vans: 120, pendentes: 1 },
  })
  m.listarContasBancarias.mockResolvedValue([{ id: 'cb1', nome: 'Conta da empresa', banco: 'Caixa', agencia: null, conta: null, ativa: true }])
  m.ligarExtrato.mockResolvedValue()
  m.nfExtrato.mockResolvedValue(1)
  m.procurarNotasExtrato.mockResolvedValue(0)
  m.classificarExtrato.mockResolvedValue()
  m.extratoClientesMes.mockResolvedValue(new Map())
  m.emAbertoComPix.mockResolvedValue({ clientes: [], sem_pix: 0 })
  vi.mocked(rel).carregarNotasFiscais.mockResolvedValue({ mes: '2026-11-01', total: 830, notas: [], sem_tomador: 830 })
})
afterEach(() => vi.useRealTimers())

describe('Extrato do banco (U28)', () => {
  it('abre no mês vigente (Tata 20/12) com o valor da NF de serviços, a conferência e as pendências de outros meses', async () => {
    render(<MemoryRouter><ExtratoBanco /></MemoryRouter>)
    expect(await screen.findByText(/Valor da NF de serviços: R\$ 830,00/)).toBeInTheDocument()
    expect(vi.mocked(rel).carregarNotasFiscais).toHaveBeenCalledWith('2026-11-01')
    expect(screen.getByRole('link', { name: /NF dos clientes/ })).toHaveAttribute('href', '/admin/contador?aba=nf&mes=2026-11')
    expect(m.extratoMes).toHaveBeenCalledWith('2026-11-01', 'cb1')
    expect(screen.getByText(/NF pendente em outros meses/)).toHaveTextContent('(2)')
    expect(screen.getByRole('region', { name: 'Conferência' })).toHaveTextContent('No sistema e não no banco: 2')
    expect(screen.getByText(/Vai para o contador como “Pró-Labore”/)).toBeInTheDocument()
  })

  it('liga o Pix do prestador à semana + pilha e mostra a diferença até fechar', async () => {
    const u = userEvent.setup({ advanceTimers: () => undefined })
    render(<MemoryRouter><ExtratoBanco /></MemoryRouter>)
    const l = await screen.findByRole('listitem', { name: /PRESTADOR/ })
    await u.click(within(l).getByRole('button', { name: 'Ligar a um lançamento' }))
    await u.click(within(l).getByRole('checkbox', { name: /Semana de 03\/11/ }))
    expect(within(l).getByText(/diferença R\$ 50,00/)).toBeInTheDocument()
    await u.click(within(l).getByRole('checkbox', { name: /Pilha/ }))
    await u.click(within(l).getByRole('button', { name: 'Salvar ligação' }))
    expect(m.ligarExtrato).toHaveBeenCalledWith('l1', [{ tipo: 'semana', id: 's1' }, { tipo: 'lancamento', id: 'd1' }])
  })

  it('procura as notas ao abrir e, se a procura falhar, a tela abre assim mesmo (Tata 31/12)', async () => {
    m.procurarNotasExtrato.mockRejectedValue(new Error('falhou'))
    render(<MemoryRouter><ExtratoBanco /></MemoryRouter>)
    expect(await screen.findByRole('listitem', { name: /PRESTADOR/ })).toBeInTheDocument()
    expect(m.procurarNotasExtrato).toHaveBeenCalledWith('2026-11-01')
  })

  it('NF digitada é gravada', async () => {
    const u = userEvent.setup({ advanceTimers: () => undefined })
    render(<MemoryRouter><ExtratoBanco /></MemoryRouter>)
    const l = await screen.findByRole('listitem', { name: /PRESTADOR/ })
    await u.type(within(l).getByLabelText('NF'), '14')
    await u.click(within(l).getByRole('button', { name: 'Salvar NF' }))
    expect(m.nfExtrato).toHaveBeenCalledWith('l1', '14', '', false)
  })

  it('mostra para onde foi o dinheiro e grava o "o que foi" digitado (Thábata 12/12)', async () => {
    const u = userEvent.setup({ advanceTimers: () => undefined })
    m.oQueFoiExtrato.mockResolvedValue()
    render(<MemoryRouter><ExtratoBanco /></MemoryRouter>)
    const l = await screen.findByRole('listitem', { name: /CARTOES CAIXA/ })
    expect(l).toHaveTextContent('Para onde foi: Vans › Combustível R$ 100,00 + Gerador › Combustível · Gasolina do gerador R$ 80,00')
    await u.type(within(l).getByLabelText(/O que foi/), 'Fatura de outubro')
    await u.tab()
    expect(m.oQueFoiExtrato).toHaveBeenCalledWith('l4', 'Fatura de outubro')
  })
})

describe('Extrato do banco com duas contas (U32)', () => {
  it('escolhe a conta: o extrato e a importação são da conta escolhida', async () => {
    m.listarContasBancarias.mockResolvedValue([
      { id: 'cb1', nome: 'Caixa', banco: 'Caixa', agencia: null, conta: null, ativa: true },
      { id: 'cb2', nome: 'Inter', banco: 'Banco Inter', agencia: '0001', conta: '123', ativa: true },
    ])
    render(<MemoryRouter><ExtratoBanco /></MemoryRouter>)
    const sel = await screen.findByLabelText('Conta')
    expect(m.extratoMes).toHaveBeenCalledWith('2026-11-01', 'cb1')
    await userEvent.setup({ advanceTimers: () => undefined }).selectOptions(sel, 'cb2')
    expect(m.extratoMes).toHaveBeenLastCalledWith('2026-11-01', 'cb2')
    expect(m.extratoMeses).toHaveBeenLastCalledWith(2026, 'cb2')
  })

  it('clientes em aberto que podem ter pago: dá baixa com o Pix (parcial) ou ignora (U67)', async () => {
    const u = userEvent.setup({ advanceTimers: () => undefined })
    m.baixaClienteExtrato.mockResolvedValue(1)
    m.emAbertoComPix.mockResolvedValue({
      sem_pix: 7,
      clientes: [
        { cliente_id: 'c1', cliente: 'Ana Flamboyant', em_aberto: 380, pix: [
          { linha_id: 'l2', data: '2026-11-05', nome: 'JESSICA M ANDRADE', valor: 300, nivel: 'provavel', motivo: 'primeiro nome igual' }] },
        { cliente_id: 'c2', cliente: 'Daniela Merit', em_aberto: 150, pix: [
          { linha_id: 'l9', data: '2026-11-08', nome: 'DANIELA ROCHA', valor: 150, nivel: 'talvez', motivo: 'primeiro nome igual' }] },
      ],
    })
    render(<MemoryRouter><ExtratoBanco /></MemoryRouter>)
    const sec = await screen.findByRole('region', { name: 'Clientes em aberto que podem ter pago' })
    expect(sec).toHaveTextContent('Outros 7 clientes em aberto')
    const ana = within(sec).getByRole('listitem', { name: 'Ana Flamboyant' })
    expect(ana).toHaveTextContent('Provável')
    expect(ana).toHaveTextContent('Pix de JESSICA M ANDRADE, R$ 300,00 em 05/11')
    expect(ana).toHaveTextContent('fica R$ 80,00 em aberto (parcial)')
    await u.click(within(ana).getByRole('button', { name: 'Dar baixa com este Pix' }))
    expect(m.baixaClienteExtrato).toHaveBeenCalledWith('l2', [{ cliente_id: 'c1', valor: 300 }])
    const dani = within(sec).getByRole('listitem', { name: 'Daniela Merit' })
    await u.click(within(dani).getByRole('button', { name: 'Não é' }))
    expect(within(sec).queryByRole('listitem', { name: 'Daniela Merit' })).not.toBeInTheDocument()
  })

  it('Pix do sócio não se liga a despesa: mostra a separação ou manda lançar a retirada (Tata 30/12)', async () => {
    const base = await m.extratoMes('2026-11-01', null)
    m.extratoMes.mockResolvedValue({ ...base, linhas: [
      linha({ id: 'a', nome: 'SOCIO A', tipo: 'retirada_socio', valor: -300, pendente: false,
        retirada: { id: 'r1', data: '2026-11-10', valor: 300, dele: 200, partes: [{ tipo: 'conta', descricao: 'Financiamento', valor: 100 }] } }),
      linha({ id: 'b', nome: 'SOCIO B', tipo: 'retirada_socio', valor: -50, pendente: false })] })
    render(<MemoryRouter><ExtratoBanco /></MemoryRouter>)
    const a = within(await screen.findByRole('listitem', { name: /SOCIO A/ }))
    expect(a.queryByRole('button', { name: 'Ligar a um lançamento' })).not.toBeInTheDocument()
    expect(a.getByText(/do sócio R\$\s200,00 \+ Financiamento R\$\s100,00/)).toBeInTheDocument()
    const b = within(screen.getByRole('listitem', { name: /SOCIO B/ }))
    expect(b.getByRole('link', { name: 'Lançar em Sócios' })).toHaveAttribute('href', '/admin/retirada?mes=2026-11')
  })
})
