import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import * as contab from '../dados/contabilidade'
import * as extrato from '../dados/extratoBanco'
import * as cartao from '../dados/faturaCartao'
import * as relatorios from '../dados/relatorios'
import * as retirada from '../dados/retirada'
import * as planilha from '../lib/planilha'
import Contabilidade from './Contabilidade'

vi.mock('../dados/contabilidade')
vi.mock('../dados/extratoBanco')
vi.mock('../dados/faturaCartao')
vi.mock('../dados/relatorios')
vi.mock('../dados/retirada')
vi.mock('../lib/planilha', async (orig) => ({ ...(await orig<typeof planilha>()), baixarPlanilha: vi.fn() }))
vi.mock('./FaturaCartao', () => ({ default: () => <p>tela da fatura</p> }))
vi.mock('./ExtratoBanco', () => ({ default: () => <p>tela do extrato</p> }))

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
  vi.mocked(extrato.extratoMeses).mockResolvedValue([{ mes: '2026-11-01', linhas: 40, pendentes: 3 }])
  vi.mocked(relatorios.carregarPagamentosContador).mockResolvedValue({ mes: '2026-11-01', total: 100, linhas: [linhaPag(true), linhaPag(false)] } as relatorios.PagamentosContador)
  vi.mocked(relatorios.carregarNotasFiscais).mockResolvedValue({ mes: '2026-11-01', total: 500, notas: [], sem_tomador: 500 })
  vi.mocked(retirada.carregarRetirada).mockResolvedValue({ mes: '2026-11-01', socios: [] } as unknown as Awaited<ReturnType<typeof retirada.carregarRetirada>>)
  vi.mocked(contab.abasFaturaSalva).mockResolvedValue([{ nome: 'Fatura', colunas: [], linhas: [] }])
  vi.mocked(contab.arquivoFaturaContador).mockReturnValue('Fatura_cartao_11-2026.xlsx')
})
afterEach(() => vi.useRealTimers())

describe('Contabilidade (Thábata 19/12)', () => {
  it('abre na Fatura do cartão e troca de aba', async () => {
    const u = userEvent.setup()
    render(<MemoryRouter initialEntries={['/admin/contabilidade']}><Contabilidade /></MemoryRouter>)
    expect(screen.getByText('tela da fatura')).toBeInTheDocument()
    await u.click(screen.getByRole('tab', { name: 'Extrato bancário' }))
    expect(screen.getByText('tela do extrato')).toBeInTheDocument()
  })

  it('Enviar ao contador: mês vigente (Tata 20/12), resumo e baixar a fatura', async () => {
    const u = userEvent.setup()
    render(<MemoryRouter initialEntries={['/admin/contabilidade?aba=contador']}><Contabilidade /></MemoryRouter>)
    expect(screen.getByRole('heading', { name: 'Enviar ao contador · novembro de 2026' })).toBeInTheDocument()
    const resumo = screen.getByRole('status', { name: 'Resumo do mês' })
    expect(await screen.findByText(/Extrato subido ✓ · Fatura importada ✓ · 1 pagamento sem NF/)).toBe(resumo)
    expect(screen.getByText('novembro de 2026 no sistema: 40 linhas, 3 sem NF')).toBeInTheDocument()
    expect(screen.getByText(/Nenhuma distribuição de lucros/)).toBeInTheDocument()
    await u.click(screen.getAllByRole('button', { name: 'Baixar' })[0])
    expect(contab.abasFaturaSalva).toHaveBeenCalledWith('f1')
    expect(planilha.baixarPlanilha).toHaveBeenCalledWith('Fatura_cartao_11-2026.xlsx', [{ nome: 'Fatura', colunas: [], linhas: [] }])
  })

  it('mostra o que falta quando não há extrato nem fatura', async () => {
    vi.mocked(cartao.listarFaturasCartao).mockResolvedValue([])
    vi.mocked(extrato.extratoMeses).mockResolvedValue([])
    render(<MemoryRouter initialEntries={['/admin/contabilidade?aba=contador']}><Contabilidade /></MemoryRouter>)
    expect(await screen.findByText(/Extrato não subido ✗ · Fatura não importada ✗/)).toBeInTheDocument()
    expect(screen.getByText('Extrato de novembro de 2026 ainda não subido.')).toBeInTheDocument()
  })
})
