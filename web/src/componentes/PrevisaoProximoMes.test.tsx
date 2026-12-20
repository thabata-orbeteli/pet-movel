import { render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import * as dados from '../dados/previsaoProximoMes'
import PrevisaoProximoMes from './PrevisaoProximoMes'

vi.mock('../dados/previsaoProximoMes')
const d = vi.mocked(dados)

beforeEach(() => {
  vi.resetAllMocks()
  d.carregarPrevisaoProximoMes.mockResolvedValue({
    mes: '2027-01-01', dias_uteis: 25, meta: 5000, meta_digitada: 5000, diferenca_meta: -4700,
    faturamento: { total: 300, atendimentos: 4, atendimentos_projetados: 2, itens: 4, sem_preco: 1,
      vans: [{ van_id: 'v1', nome: 'Van 1', faturamento: 200, atendimentos: 3 }] },
    contas: [{ origem: 'conta_fixa', vencimento: '2027-01-10', descricao: 'Aluguel', categoria: 'Contador', fornecedor: null, valor: 1000, previsto: true }],
    contas_total: 1000, saldo: -700,
  })
})

describe('previsão do próximo mês (U29)', () => {
  it('pede o mês seguinte ao escolhido e mostra faturamento, meta, contas e sobra', async () => {
    render(<PrevisaoProximoMes mes="2026-12-01" />)
    expect(await screen.findByText(/sobra prevista/i)).toBeInTheDocument()
    expect(d.carregarPrevisaoProximoMes).toHaveBeenCalledWith('2027-01-01')
    expect(screen.getByRole('heading', { name: /previsão de janeiro/i })).toBeInTheDocument()
    expect(screen.getByText(/1 serviço sem preço/)).toBeInTheDocument()
    expect(screen.getByText('Aluguel')).toBeInTheDocument()
    expect(screen.getByText('Conta fixa (prevista)')).toBeInTheDocument()
    expect(screen.getByText('10/01')).toBeInTheDocument()
  })

  it('linha do cartão com as parcelas do mês, abrindo a lista (Thábata 20/12)', async () => {
    d.carregarPrevisaoProximoMes.mockResolvedValue({
      mes: '2027-01-01', dias_uteis: 25, meta: null, meta_digitada: null, diferenca_meta: null,
      faturamento: { total: 300, atendimentos: 4, atendimentos_projetados: 0, itens: 4, sem_preco: 0, vans: [] },
      contas: [{ origem: 'parcelas_cartao', vencimento: '2027-01-15', descricao: 'Cartão Caixa: 1 parcela já conhecida', categoria: 'Cartão',
        fornecedor: null, valor: 100, previsto: true,
        parcelas: [{ mes: '2027-01-01', vencimento: '2027-01-15', descricao: 'PTD 03 DE 05', parcela: '4/5', valor: 100, fornecedor_id: null, cartao_id: 'c1' }] }],
      contas_total: 100, saldo: 200,
    })
    render(<PrevisaoProximoMes mes="2026-12-01" />)
    expect(await screen.findByText('Cartão Caixa: 1 parcela já conhecida')).toBeInTheDocument()
    expect(screen.getByText('Cartão (parcelas)')).toBeInTheDocument()
    expect(screen.getByText('PTD 03 DE 05 · parcela 4/5 · R$ 100,00')).toBeInTheDocument()
  })
})
