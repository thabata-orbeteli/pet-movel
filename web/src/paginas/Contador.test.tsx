import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import * as agendaFixa from '../dados/agendaFixa'
import * as contab from '../dados/contabilidade'
import * as contasPagar from '../dados/contasPagar'
import * as extrato from '../dados/extratoBanco'
import * as cartao from '../dados/faturaCartao'
import * as relatorios from '../dados/relatorios'
import * as retirada from '../dados/retirada'
import * as planilha from '../lib/planilha'
import Contador from './Contador'

vi.mock('../dados/agendaFixa')
vi.mock('../dados/contabilidade')
vi.mock('../dados/contasPagar')
vi.mock('../dados/extratoBanco')
vi.mock('../dados/faturaCartao')
vi.mock('../dados/relatorios')
vi.mock('../dados/retirada')
vi.mock('../lib/planilha', async (orig) => ({ ...(await orig<typeof planilha>()), baixarPlanilha: vi.fn() }))

const linhaPag = (sem_nf: boolean) => ({ data: '2026-11-10', origem: 'despesa' as const, fornecedor: 'F', cnpj: null, descricao: 'x',
  categoria: 'C', forma: 'pix', valor: 50, nf: sem_nf ? null : '12', valor_nf: null, sem_nf })

beforeEach(() => {
  vi.resetAllMocks()
  vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-11-19T15:00:00Z') })
  vi.mocked(cartao.listarFaturasCartao).mockResolvedValue([
    { id: 'f1', mes: '2026-11-01', vencimento: '2026-11-20', total: 1234.5, pago_em: '2026-11-20', forma_pagamento: 'pix', cartao_id: 'k1' },
  ])
  vi.mocked(cartao.listarCartoes).mockResolvedValue([{ id: 'k1', nome: 'Caixa', final: null, dia_vencimento: 20, ativo: true }])
  vi.mocked(extrato.listarContasBancarias).mockResolvedValue([{ id: 'b1', nome: 'Caixa', ativa: true } as extrato.ContaBancaria])
  vi.mocked(extrato.extratoMeses).mockImplementation(async (a) => (a === 2026 ? [{ mes: '2026-11-01', linhas: 40, pendentes: 3 }] : []))
  vi.mocked(relatorios.carregarPagamentosContador).mockResolvedValue({ mes: '2026-11-01', total: 100, linhas: [linhaPag(true), linhaPag(false)] } as relatorios.PagamentosContador)
  vi.mocked(relatorios.carregarNotasFiscais).mockResolvedValue({ mes: '2026-11-01', total: 500, notas: [], sem_tomador: 500 })
  vi.mocked(retirada.carregarRetirada).mockResolvedValue({ mes: '2026-11-01', socios: [] } as unknown as Awaited<ReturnType<typeof retirada.carregarRetirada>>)
  vi.mocked(contab.planilhasAntes).mockResolvedValue([])
  vi.mocked(contab.baixarFaturasAno).mockResolvedValue()
  vi.mocked(contab.baixarExtratosAno).mockResolvedValue()
  vi.mocked(agendaFixa.dadosReaisDesde).mockResolvedValue('2026-11-01')
})
afterEach(() => vi.useRealTimers())

describe('Contabilidade (Tata 31/12)', () => {
  it('o mês escolhido continua ao trocar de aba (Tata 31/12: tela própria, três abas)', async () => {
    const u = userEvent.setup()
    render(<MemoryRouter initialEntries={['/admin/contador']}><Contador /></MemoryRouter>)
    expect(screen.getAllByRole('tab').map((t) => t.textContent?.split(' · ')[0])).toEqual(['Enviar no mês', 'NF dos clientes', 'Pagamentos sem NF'])
    await u.click(screen.getByRole('button', { name: 'Mês anterior' }))
    await u.click(screen.getByRole('tab', { name: 'NF dos clientes' }))
    expect(screen.getByRole('heading', { name: 'Contabilidade · outubro de 2026' })).toBeInTheDocument()
    expect(screen.queryByRole('list', { name: 'Arquivos para o contador' })).not.toBeInTheDocument()
  })

  it('Contabilidade: mês vigente (Tata 20/12), resumo e baixar a fatura', async () => {
    const u = userEvent.setup()
    render(<MemoryRouter initialEntries={['/admin/contador']}><Contador /></MemoryRouter>)
    expect(screen.getByRole('heading', { name: 'Contabilidade · novembro de 2026' })).toBeInTheDocument()
    const resumo = screen.getByRole('status', { name: 'Resumo do mês' })
    expect(await screen.findByText(/Extrato subido ✓ · Fatura importada ✓ · 1 pagamento sem NF/)).toBe(resumo)
    expect(screen.getByText('novembro de 2026 no sistema: 40 linhas, 3 sem NF')).toBeInTheDocument()
    expect(screen.getByText(/Nenhuma distribuição de lucros/)).toBeInTheDocument()
    await u.click(screen.getByRole('button', { name: 'Baixar a planilha do cartão de 2026' }))
    expect(contab.baixarFaturasAno).toHaveBeenCalledWith(2026)
    expect(screen.getByRole('button', { name: 'Baixar a planilha do cartão de 2027' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Baixar os extratos de 2027' })).toBeDisabled()
    await u.click(screen.getByRole('button', { name: 'Baixar os extratos de 2026' }))
    expect(contab.baixarExtratosAno).toHaveBeenCalledWith(2026, 'b1', undefined)
  })

  it('meses de antes do app (Tata 31/12): junta a planilha e continua valendo no ano seguinte (um botão por ano)', async () => {
    const u = userEvent.setup()
    vi.mocked(contab.planilhasAntes).mockResolvedValue([{ id: 'a', tipo: 'extrato', conta_id: 'b1', abas: [{ mes: '2026-10-01', colunas: [], linhas: [] }] }])
    render(<MemoryRouter initialEntries={['/admin/contador']}><Contador /></MemoryRouter>)
    expect(await screen.findByText('Com 1 mês de antes do app.')).toBeInTheDocument()
    await u.upload(screen.getByLabelText('Trocar planilha'), new File(['x'], 'errado.xlsx'))
    expect(await screen.findByText(/Não consegui abrir o arquivo/)).toBeInTheDocument()
    expect(contab.guardarPlanilhaAntes).not.toHaveBeenCalled()
    await u.click(screen.getByRole('button', { name: 'Próximo mês' }))
    await u.click(screen.getByRole('button', { name: 'Próximo mês' }))
    expect(await screen.findByRole('heading', { name: /janeiro de 2027/ })).toBeInTheDocument()
    expect(await screen.findByText('Com 1 mês de antes do app.')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Baixar os extratos de 2026' })).toBeEnabled()
    expect(screen.getByLabelText('Juntar a planilha de janeiro a outubro de 2026')).toBeInTheDocument()
  })

  it('mostra o que falta quando não há extrato nem fatura', async () => {
    vi.mocked(cartao.listarFaturasCartao).mockResolvedValue([])
    vi.mocked(extrato.extratoMeses).mockResolvedValue([])
    render(<MemoryRouter initialEntries={['/admin/contador']}><Contador /></MemoryRouter>)
    expect(await screen.findByText(/Extrato não subido ✗ · Fatura não importada ✗/)).toBeInTheDocument()
    expect(screen.getByText('Extrato de novembro de 2026 ainda não subido.')).toBeInTheDocument()
  })

  it('pagamentos do mês (saíram de Relatórios, U86): CNPJ, linha sem NF e Incluir NF grava e recarrega', async () => {
    const u = userEvent.setup({ advanceTimers: vi.advanceTimersByTime })
    vi.mocked(relatorios.carregarPagamentosContador).mockResolvedValue({
    mes: '2026-11-01', total: 150,
    linhas: [
      { id: 'l1', data: '2026-12-05', origem: 'despesa', fornecedor: 'Posto Bom', cnpj: '12345678000190', descricao: 'Combustível', categoria: 'Combustível',
        forma: 'pix', valor: 100, nf: '123', valor_nf: null, sem_nf: false },
      { id: 'l2', data: '2026-12-10', origem: 'despesa', fornecedor: null, cnpj: null, descricao: 'Contador', categoria: 'Contador',
        forma: 'boleto', valor: 50, nf: null, valor_nf: null, sem_nf: true },
    ],
  })
    vi.mocked(contasPagar.definirNfDespesa).mockResolvedValue()
    render(<MemoryRouter initialEntries={['/admin/contador?aba=pagamentos&mes=2026-11']}><Contador /></MemoryRouter>)
    const t = within(await screen.findByRole('table', { name: 'Pagamentos do mês' }))
    // abre só com os que faltam; "Todos" mostra o resto
    expect(t.queryByRole('row', { name: /Posto Bom/ })).not.toBeInTheDocument()
    await u.click(screen.getByRole('button', { name: 'Todos · 2' }))
    expect(t.getByRole('row', { name: /Posto Bom/ })).toHaveTextContent('12.345.678/0001-90')
    expect(t.getByRole('button', { name: 'Editar NF de Combustível' })).toBeInTheDocument()
    expect(screen.getByRole('tab', { name: 'Pagamentos sem NF · 1' })).toBeInTheDocument()
    await u.click(t.getByRole('button', { name: 'Incluir NF de Contador' }))
    await u.type(t.getByLabelText('Número da NF'), '555')
    await u.click(t.getByRole('button', { name: 'Salvar NF' }))
    expect(contasPagar.definirNfDespesa).toHaveBeenCalledWith('l2', '555')
    expect(relatorios.carregarPagamentosContador).toHaveBeenCalledTimes(2)
  })

  it('notas fiscais do mês (saíram de Relatórios, U86): uma por cliente marcado, sem CPF destacado, copiar (U35)', async () => {
    const u = userEvent.setup({ advanceTimers: vi.advanceTimersByTime })
    const escrever = vi.fn().mockResolvedValue(undefined)
    Object.defineProperty(navigator, 'clipboard', { value: { writeText: escrever }, configurable: true })
    vi.mocked(relatorios.carregarNotasFiscais).mockResolvedValue({
    mes: '2026-11-01', total: 500, sem_tomador: 230,
    notas: [
      { cliente_id: 'c1', nome: 'Ana', documento: '52998224725', tipo: 'PF', sem_cpf: false, valor: 120 },
      { cliente_id: 'c2', nome: 'Bia Pet Ltda', documento: '11222333000181', tipo: 'PJ', sem_cpf: false, valor: 90 },
      { cliente_id: 'c3', nome: 'Cris', documento: null, tipo: null, sem_cpf: true, valor: 60 },
    ],
  })
    render(<MemoryRouter initialEntries={['/admin/contador?aba=nf']}><Contador /></MemoryRouter>)
    const t = within(await screen.findByRole('table', { name: 'Notas fiscais do mês' }))
    expect(t.getByRole('row', { name: /Ana/ })).toHaveTextContent('529.982.247-25')
    expect(t.getByRole('row', { name: /Cris/ })).toHaveTextContent('sem CPF')
    expect(t.getByRole('row', { name: /Sem tomador/ })).toHaveTextContent('R$ 230,00')
    expect(t.getByRole('row', { name: /Total do mês/ })).toHaveTextContent('R$ 500,00')
    await u.click(screen.getByRole('button', { name: 'Copiar lista' }))
    expect(escrever.mock.calls[0][0]).toContain('4. Sem tomador: R$')
  })
})
