import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import * as acerto from '../dados/acerto'
import * as clientes from '../dados/clientes'
import * as dados from '../dados/parcerias'
import Parceiros from './Parceiros'

vi.mock('../dados/parcerias')
vi.mock('../dados/clientes')
vi.mock('../dados/acerto')
const d = vi.mocked(dados)
const cl = vi.mocked(clientes)

beforeEach(() => {
  vi.resetAllMocks()
  d.listarParceiros.mockResolvedValue([{ id: 'p1', nome: 'Petlove', ativo: true, tipo: 'comissao' }, { id: 'p2', nome: 'Antigo', ativo: false, tipo: 'comissao' },
    { id: 'p3', nome: 'Adriano', ativo: true, tipo: 'clientes' }])
  d.carregarAtendimentosClientes.mockResolvedValue({ atendimentos: [], ajustes: {}, contas: {} })
  d.criarParceiro.mockResolvedValue('p3')
  d.renomearParceiro.mockResolvedValue()
  d.mudarTipoParceiro.mockResolvedValue()
  d.clientesComParceiro.mockResolvedValue(new Map([['c1', 'p3']]))
  d.listarClientesDoParceiro.mockResolvedValue([{ id: 'c1', nome: 'Bruna', rotulo: 'Swiss Park L 622 · Bruna' }])
  d.marcarClienteDoParceiro.mockResolvedValue()
  d.desmarcarClienteDoParceiro.mockResolvedValue()
  d.ativarParceiro.mockResolvedValue()
  d.apagarParceiro.mockRejectedValue(new Error('Este parceiro já tem lançamentos ou clientes: desative em vez de apagar'))
  d.listarProdutosCliente.mockResolvedValue([
    { id: 'a1', data: '2026-12-05T15:00:00Z', clienteId: 'c1', cliente: 'Bruna', descricao: 'Ração Golden 15 kg', valor: 189.9, estornoDe: null, estornado: false },
  ])
  d.lancarProdutoCliente.mockResolvedValue()
  d.estornarProdutoCliente.mockResolvedValue()
  d.definirDepositoParceiro.mockResolvedValue()
  vi.mocked(acerto.listarSociosAcerto).mockResolvedValue([{ id: 's1', nome: 'Carlos', ativo: true }])
  cl.listarClientes.mockResolvedValue([
    { id: 'c1', nome: 'Bruna', torre: null, apto: null, bairro: null, ativo: true, completar_endereco: false, sem_contato: false, condominio: null },
    { id: 'c2', nome: 'Carla', torre: null, apto: null, bairro: null, ativo: true, completar_endereco: false, sem_contato: false, condominio: null, pets: [{ nome: 'Mel' }] },
  ])
})

const abrir = () => render(<MemoryRouter initialEntries={['/admin/parceiros?mes=2026-12']}><Parceiros /></MemoryRouter>)

describe('Equipe › Parceiros', () => {
  it('diz em que conta o parceiro deposita (Tata 30/12)', async () => {
    const u = userEvent.setup()
    abrir()
    await u.click(await screen.findByRole('button', { name: 'Clientes de Adriano (1)' }))
    const conta = await screen.findByRole('combobox', { name: 'Adriano deposita na conta de' })
    expect(conta).toHaveValue('Empresa')
    await u.clear(conta)
    await u.type(conta, 'Carl')
    await u.click(await screen.findByRole('option', { name: 'Carlos' }))
    expect(d.definirDepositoParceiro).toHaveBeenCalledWith('p3', 's1')
  })

  it('cadastro: adicionar, editar, desativar e apagar (usado avisa)', async () => {
    const u = userEvent.setup()
    vi.spyOn(window, 'confirm').mockReturnValue(true)
    abrir()
    expect(await screen.findByText('Petlove')).toBeInTheDocument()
    expect(screen.getByText(/Antigo · desativado/)).toBeInTheDocument()
    // só o tipo Comissão tem "Lançar comissão" (Adriano é só relatório)
    expect(screen.getAllByRole('link', { name: 'Lançar comissão' })).toHaveLength(1)
    expect(screen.getByRole('link', { name: 'Lançar comissão' }).getAttribute('href')).toMatch(/\/admin\/receitas\?mes=\d{4}-\d{2}&receita=p1/)

    await u.click(screen.getByRole('button', { name: '+ Novo parceiro' }))
    await u.type(screen.getByRole('textbox', { name: 'Nome do novo parceiro' }), 'Cobasi')
    await u.click(screen.getByRole('button', { name: 'Salvar' }))
    expect(d.criarParceiro).toHaveBeenCalledWith('Cobasi', 'comissao')

    const tipo = screen.getByRole('combobox', { name: 'Tipo de Petlove' })
    await u.clear(tipo)
    await u.type(tipo, 'Relat')
    await u.click(await screen.findByRole('option', { name: 'Relatório de clientes' }))
    expect(d.mudarTipoParceiro).toHaveBeenCalledWith('p1', 'clientes')

    await u.click(screen.getByRole('button', { name: 'Editar Petlove' }))
    const nome = screen.getByRole('textbox', { name: 'Novo nome' })
    await u.clear(nome)
    await u.type(nome, 'Petlove SA')
    await u.click(screen.getByRole('button', { name: 'Salvar' }))
    expect(d.renomearParceiro).toHaveBeenCalledWith('p1', 'Petlove SA')

    await u.click(screen.getByRole('button', { name: 'Reativar Antigo' }))
    expect(d.ativarParceiro).toHaveBeenCalledWith('p2', true)

    await u.click(screen.getByRole('button', { name: 'Apagar Petlove' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('desative em vez de apagar')
  })

  it('clientes do Adriano: marcar e tirar por aqui', async () => {
    const u = userEvent.setup()
    abrir()
    await u.click(await screen.findByRole('button', { name: 'Clientes de Adriano (1)' }))
    const g = within(await screen.findByRole('group', { name: 'Clientes Adriano' }))
    expect(g.getByText('Bruna')).toBeInTheDocument()
    await u.click(g.getByRole('combobox', { name: 'Adicionar cliente' }))
    // quem já é de um parceiro não aparece de novo
    expect(screen.queryByRole('option', { name: /Bruna/ })).toBeNull()
    await u.click(await screen.findByRole('option', { name: /Carla/ }))
    expect(d.marcarClienteDoParceiro).toHaveBeenCalledWith('c2', 'p3')
    await u.click(g.getByRole('button', { name: 'Tirar Bruna' }))
    expect(d.desmarcarClienteDoParceiro).toHaveBeenCalledWith('c1', 'p3')
  })

  it('produto para o cliente: lança na fatura do mês e estorna', async () => {
    const u = userEvent.setup()
    vi.spyOn(window, 'confirm').mockReturnValue(true)
    abrir()
    const t = await screen.findByRole('table')
    expect(within(t).getByText('Ração Golden 15 kg')).toBeInTheDocument()
    expect(within(t).getAllByText('R$ 189,90').length).toBe(2) // linha e total

    const f = within(screen.getByRole('form', { name: 'Novo produto para cliente' }))
    await u.click(f.getByRole('combobox', { name: 'Cliente' }))
    await u.click(await screen.findByRole('option', { name: /Carla/ }))
    await u.type(f.getByRole('textbox', { name: 'Produto' }), 'Shampoo')
    await u.type(f.getByRole('textbox', { name: 'Valor' }), '35,50')
    await u.click(f.getByRole('button', { name: 'Lançar na fatura' }))
    expect(d.lancarProdutoCliente).toHaveBeenCalledWith('c2', '2026-12-01', 35.5, 'Shampoo')

    await u.click(within(t).getByRole('button', { name: 'Estornar Ração Golden 15 kg de Bruna' }))
    expect(d.estornarProdutoCliente).toHaveBeenCalledWith('a1')
  })
})
