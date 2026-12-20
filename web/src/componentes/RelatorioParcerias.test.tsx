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
  d.listarClientesDoParceiro.mockResolvedValue([{ id: 'c1', nome: 'Bruna' }])
  d.carregarAtendimentosClientes.mockResolvedValue({
    atendimentos: [{ data: '2026-12-02', cliente_id: 'c1', itens: [{ feito: true, pet: { nome: 'Rex' }, servico: { nome: 'Tosa' }, valor: { valor: 90 } }] }],
    ajustes: {},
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
    expect(within(t).getAllByText('R$ 90,00').length).toBeGreaterThan(0)
    expect(d.carregarAtendimentosClientes).toHaveBeenCalledWith(['c1'], '2026-12-01')
  })

  it('marcar e tirar clientes', async () => {
    const u = userEvent.setup()
    abrir(<ClientesDoParceiro mes="2026-12-01" />)
    await u.click(await screen.findByRole('button', { name: 'Marcar clientes (1)' }))
    const g = within(screen.getByRole('group', { name: 'Clientes Adriano' }))
    await u.click(g.getByRole('combobox', { name: 'Adicionar cliente' }))
    // quem já é de um parceiro não aparece de novo
    expect(screen.queryByRole('option', { name: /Bruna/ })).toBeNull()
    await u.click(await screen.findByRole('option', { name: /Carla/ }))
    expect(d.marcarClienteDoParceiro).toHaveBeenCalledWith('c2', 'p2')
    await u.click(g.getByRole('button', { name: 'Tirar Bruna' }))
    expect(d.desmarcarClienteDoParceiro).toHaveBeenCalledWith('c1', 'p2')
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
