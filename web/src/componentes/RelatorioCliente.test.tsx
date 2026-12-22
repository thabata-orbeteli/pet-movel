import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router'
import { describe, expect, it, vi } from 'vitest'
import * as clientes from '../dados/clientes'
import * as valores from '../dados/valores'
import RelatorioCliente from './RelatorioCliente'

vi.mock('../dados/clientes')
vi.mock('../dados/valores')

describe('Atendimentos por cliente (Thábata 19/12)', () => {
  it('digita o nome, escolhe e vê os atendimentos separados por mês', async () => {
    vi.mocked(clientes.listarClientes).mockResolvedValue([
      { id: 'c1', nome: 'Ana Souza', torre: null, apto: null, bairro: null, ativo: true, completar_endereco: false, sem_contato: false,
        condominio: { nome: 'Domo', bairro: null }, pets: [{ nome: 'Rex' }] },
    ])
    const lista = vi.mocked(valores.listarAtendimentosClientePeriodo).mockResolvedValue([
      { id: 'a1', data: '2026-11-10', situacao: 'finalizado', van: { nome: 'Van 1' }, cliente: { id: 'c1' }, itens: [] },
      { id: 'a2', data: '2026-12-03', situacao: 'finalizado', van: { nome: 'Van 2' }, cliente: { id: 'c1' }, itens: [] },
      { id: 'a3', data: '2026-12-10', situacao: 'cancelado', van: { nome: 'Van 2' }, cliente: { id: 'c1' }, itens: [] },
    ])
    vi.mocked(valores.carregarValores).mockResolvedValue(new Map([
      ['a1', [{ atendimento_id: 'a1', atendimento_item_id: 'i1', valor: 80, gravado: true, ajustado: false, motivo: null, valor_original: null }]],
      ['a2', [{ atendimento_id: 'a2', atendimento_item_id: 'i2', valor: 90, gravado: true, ajustado: false, motivo: null, valor_original: null }]],
    ]))
    const u = userEvent.setup()
    render(<MemoryRouter><RelatorioCliente mes="2026-12-01" /></MemoryRouter>)
    await u.type(screen.getByRole('combobox', { name: 'Cliente' }), 'rex')
    await u.click(await screen.findByRole('option', { name: /Ana Souza/ }))
    expect(lista).toHaveBeenCalledWith('c1', '2026-01-01', '2026-12-31')
    expect(await screen.findByText(/2 atendimentos no período · R\$ 170,00/)).toBeInTheDocument()
    const dez = screen.getByRole('table', { name: 'Atendimentos de dezembro de 2026' })
    expect(within(dez).getByText('03/12')).toBeInTheDocument()
    expect(within(dez).getByText('R$ 90,00')).toBeInTheDocument()
    expect(within(dez).queryByText('10/12')).not.toBeInTheDocument() // U104: cancelado não aparece
    expect(screen.getByRole('table', { name: 'Atendimentos de novembro de 2026' })).toBeInTheDocument()
  })
  it('vindo da ficha (?cliente=), já abre o cliente', async () => {
    vi.mocked(clientes.listarClientes).mockResolvedValue([])
    const lista = vi.mocked(valores.listarAtendimentosClientePeriodo).mockResolvedValue([])
    vi.mocked(valores.carregarValores).mockResolvedValue(new Map())
    render(<MemoryRouter initialEntries={['/admin/relatorios?aba=cliente&cliente=c9']}><RelatorioCliente mes="2026-12-01" /></MemoryRouter>)
    expect(await screen.findByText('Nenhum atendimento neste período.')).toBeInTheDocument()
    expect(lista).toHaveBeenCalledWith('c9', '2026-01-01', '2026-12-31')
  })
})
