import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import * as clientes from '../dados/clientes'
import * as dados from '../dados/parcerias'
import { ClientesDoParceiro, ReceitasParcerias } from './RelatorioParcerias'

vi.mock('../dados/parcerias')
vi.mock('../dados/clientes')
const d = vi.mocked(dados)
const cl = vi.mocked(clientes)

beforeEach(() => {
  vi.resetAllMocks()
  d.listarParceiros.mockResolvedValue([{ id: 'p1', nome: 'Petlove', ativo: true, tipo: 'comissao' }, { id: 'p2', nome: 'Adriano', ativo: true, tipo: 'clientes' }])
  d.listarClientesDoParceiro.mockResolvedValue([{ id: 'c1', nome: 'Bruna', rotulo: 'Swiss Park L 622 · Bruna' }])
  d.carregarAtendimentosClientes.mockResolvedValue({
    atendimentos: [{ data: '2026-12-02', cliente_id: 'c1', itens: [{ feito: true, pet: { nome: 'Rex' }, servico: { nome: 'Tosa' }, valor: { valor: 90 } }] }],
    ajustes: {},
    contas: {},
  })
  d.clientesComParceiro.mockResolvedValue(new Map([['c1', 'p2']]))
  d.marcarClienteDoParceiro.mockResolvedValue()
  d.desmarcarClienteDoParceiro.mockResolvedValue()
  d.definirReceitaParceria.mockResolvedValue()
  d.carregarReceitasParcerias.mockResolvedValue([
    { id: 'r1', data: '2026-12-05', mes: '2026-12-01', parceiroId: 'p1', parceiro: 'Petlove', descricao: 'Comissão nov', valor: 250, nf: null },
  ])
  cl.listarClientes.mockResolvedValue([
    { id: 'c1', nome: 'Bruna', torre: null, apto: null, bairro: null, ativo: true, completar_endereco: false, sem_contato: false, condominio: null },
    { id: 'c2', nome: 'Carla', torre: null, apto: null, bairro: null, ativo: true, completar_endereco: false, sem_contato: false, condominio: null, pets: [{ nome: 'Mel' }] },
  ])
})

const abrir = (el: React.ReactNode) => render(<MemoryRouter>{el}</MemoryRouter>)

describe('Clientes Adriano', () => {
  it('abre no Adriano com os atendimentos do mês', async () => {
    abrir(<ClientesDoParceiro mes="2026-12-01" />)
    expect(await screen.findByRole('heading', { name: 'Clientes Adriano' })).toBeInTheDocument()
    const t = await screen.findByRole('table', { name: 'Atendimentos dos clientes Adriano' })
    expect(within(t).getByText('Rex')).toBeInTheDocument()
    expect(within(t).getAllByText('Swiss Park L 622 · Bruna').length).toBeGreaterThan(0) // casa e nome, igual na Agenda (Tata 30/12)
    expect(within(t).getAllByText('R$ 90,00').length).toBeGreaterThan(0)
    expect(d.carregarAtendimentosClientes).toHaveBeenCalledWith(['c1'], '2026-12-01')
  })

  it('quem pagou em parte continua, com o que falta (Tata 31/12)', async () => {
    d.carregarAtendimentosClientes.mockResolvedValue({ atendimentos: [], ajustes: {}, contas: { c1: { faturas: [{ mes: '2026-12-01', total: 90 }], pago: 40 } } })
    abrir(<ClientesDoParceiro mes="2027-01-01" />)
    const t = await screen.findByRole('table', { name: 'Atendimentos dos clientes Adriano' })
    expect(within(t).getByRole('row', { name: /Em aberto de dezembro de 2026/ })).toHaveTextContent('R$ 50,00')
    expect(within(t).getByRole('row', { name: /Falta pagar ao todo/ })).toHaveTextContent('R$ 50,00')
  })

  it('a lista só exibe: marcar clientes fica no Cadastro, na mesma tela (U86)', async () => {
    abrir(<ClientesDoParceiro mes="2026-12-01" />)
    expect(await screen.findByRole('heading', { name: 'Clientes Adriano' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Marcar clientes/ })).toBeNull()
    expect(screen.getByText(/no Cadastro, no alto desta tela/)).toBeInTheDocument()
  })
})

describe('Receitas de parcerias', () => {
  it('mostra a receita do mês e lança a NF que faltava', async () => {
    const u = userEvent.setup()
    abrir(<ReceitasParcerias mes="2026-12-01" />)
    expect(await screen.findByText('Comissão nov')).toBeInTheDocument()
    expect(screen.getByText(/1 receita sem NF/)).toBeInTheDocument()
    await u.click(screen.getByRole('button', { name: 'Lançar NF' }))
    await u.type(screen.getByLabelText('Número da NF de Petlove'), '55')
    await u.click(screen.getByRole('button', { name: 'Salvar' }))
    expect(d.definirReceitaParceria).toHaveBeenCalledWith('r1', 'p1', '55')
  })
})
