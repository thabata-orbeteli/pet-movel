import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import * as dados from '../dados/despesas'
import * as parcerias from '../dados/parcerias'
import * as planilha from '../lib/planilha'
import Despesas from './Despesas'
import OutrasReceitas from './OutrasReceitas'

vi.mock('../dados/despesas')
vi.mock('../dados/contasPagar')
vi.mock('../dados/parcerias')
vi.mock('../lib/planilha', async (orig) => ({ ...(await orig<typeof planilha>()), baixarPlanilha: vi.fn() }))
const d = vi.mocked(dados)
const pa = vi.mocked(parcerias)

const base = { parcela_numero: null, parcela_total: null, vencimento: null, pago_em: null }
function mes(fechado = false): dados.DespesasDoMes {
  return {
    vans: [{ id: 'v1', nome: 'Van 1', ativa: true }, { id: 'v2', nome: 'Van 2', ativa: true }],
    categorias: [], fornecedores: [], gastosCaixa: [], fechado,
    lancamentos: [
      { ...base, id: 'l1', data: '2026-12-05', tipo: 'despesa', categoria_id: 'c1', descricao: 'Escritório X', valor: 100, divisao: 'uma', rateio: [{ van_id: 'v1', valor: 100 }] },
      { ...base, id: 'r1', data: '2026-12-10', tipo: 'receita', categoria_id: null, descricao: 'Reembolso Adriano', valor: 80, divisao: 'uma', rateio: [{ van_id: 'v2', valor: 80 }] },
      { ...base, id: 'r2', data: '2026-12-12', tipo: 'receita', categoria_id: null, descricao: 'Comissão Petlove', valor: 250.5, nf: '321', divisao: 'uma', rateio: [{ van_id: 'v1', valor: 250.5 }] },
    ],
  }
}

beforeEach(() => {
  vi.resetAllMocks()
  vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-23T15:00:00Z') })
  d.carregarDespesas.mockResolvedValue(mes())
  d.salvarLancamento.mockResolvedValue('novo')
  d.apagarLancamento.mockResolvedValue(1)
  pa.listarParceiros.mockResolvedValue([{ id: 'p1', nome: 'Petlove', ativo: true, tipo: 'comissao' }])
  pa.definirReceitaParceria.mockResolvedValue()
})
afterEach(() => { vi.useRealTimers() })

const abrir = (url = '/admin/receitas') => render(
  <MemoryRouter initialEntries={[url]}>
    <Routes>
      <Route path="/admin/receitas" element={<OutrasReceitas />} />
      <Route path="/admin/despesas" element={<Despesas />} />
    </Routes>
  </MemoryRouter>)

describe('Outras receitas (Tata 23/12)', () => {
  it('lista só as receitas, com o total e a planilha', async () => {
    const u = userEvent.setup()
    abrir()
    const l = within(await screen.findByRole('region', { name: 'Receitas do mês' }))
    expect(l.getByText('Reembolso Adriano')).toBeInTheDocument()
    expect(l.queryByText('Escritório X')).not.toBeInTheDocument()
    expect(l.getByRole('row', { name: /Total do mês/ })).toHaveTextContent('330,50')
    await u.click(l.getByRole('button', { name: 'Baixar planilha: Outras receitas' }))
    const [, abas] = vi.mocked(planilha.baixarPlanilha).mock.calls[0]
    expect(abas[0].linhas).toHaveLength(2)
  })

  it('lança receita sem categoria, sem parceiro e sem mexer na parceria', async () => {
    const u = userEvent.setup()
    abrir()
    await u.click(await screen.findByRole('button', { name: '+ Nova receita' }))
    const f = within(screen.getByRole('group', { name: 'Novo lançamento' }))
    await u.type(f.getByLabelText('Descrição'), 'Reembolso Adriano: toalhas')
    await u.type(f.getByLabelText('Valor'), '80')
    await u.click(f.getByRole('button', { name: 'Salvar' }))
    expect(d.salvarLancamento).toHaveBeenCalledWith(expect.objectContaining({
      p_tipo: 'receita', p_categoria: null, p_descricao: 'Reembolso Adriano: toalhas', p_valor: 80 }))
    expect(pa.definirReceitaParceria).not.toHaveBeenCalled()
  })

  it('receita de parceria grava o parceiro e a NF', async () => {
    const u = userEvent.setup()
    abrir()
    await u.click(await screen.findByRole('button', { name: '+ Nova receita' }))
    const f = within(screen.getByRole('group', { name: 'Novo lançamento' }))
    await u.click(f.getByRole('combobox', { name: 'Parceiro (opcional)' }))
    await u.click(await screen.findByRole('option', { name: 'Petlove' }))
    await u.type(f.getByLabelText(/NF emitida/), '321')
    await u.type(f.getByLabelText('Valor'), '250')
    await u.click(f.getByRole('button', { name: 'Salvar' }))
    expect(pa.definirReceitaParceria).toHaveBeenCalledWith('novo', 'p1', '321')
  })

  it.each(['/admin/receitas', '/admin/despesas'])('"Lançar comissão" abre como receita do parceiro (%s; o antigo redireciona)', async (rota) => {
    const u = userEvent.setup()
    abrir(`${rota}?mes=2026-12&receita=p1`)
    const f = within(await screen.findByRole('group', { name: 'Novo lançamento' }))
    expect(f.getByLabelText('Descrição')).toHaveValue('Comissão Petlove')
    await u.type(f.getByLabelText('Valor'), '250')
    await u.click(f.getByRole('button', { name: 'Salvar' }))
    expect(d.salvarLancamento).toHaveBeenCalledWith(expect.objectContaining({ p_tipo: 'receita', p_descricao: 'Comissão Petlove' }))
    expect(pa.definirReceitaParceria).toHaveBeenCalledWith('novo', 'p1', null)
  })

  it('edita e apaga', async () => {
    const u = userEvent.setup()
    abrir()
    await u.click(await screen.findByRole('button', { name: 'Editar Reembolso Adriano 10/12' }))
    await u.click(within(screen.getByRole('group', { name: 'Editar lançamento' })).getByRole('button', { name: 'Salvar alterações' }))
    expect(d.salvarLancamento).toHaveBeenCalledWith(expect.objectContaining({ p_tipo: 'receita', p_valor: 80, p_vans: ['v2'] }), 'r1')
    await u.click(await screen.findByRole('button', { name: 'Apagar Reembolso Adriano 10/12' }))
    await u.click(within(screen.getByRole('group', { name: 'Apagar Reembolso Adriano' })).getByRole('button', { name: 'Apagar' }))
    expect(d.apagarLancamento).toHaveBeenCalledWith('r1', 'Apagado pelo administrador', false)
  })

  it('mês fechado é só leitura', async () => {
    d.carregarDespesas.mockResolvedValue(mes(true))
    abrir()
    expect(await screen.findByText(/Mês fechado: só leitura/)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Nova receita|Editar|Apagar/ })).not.toBeInTheDocument()
  })
})
