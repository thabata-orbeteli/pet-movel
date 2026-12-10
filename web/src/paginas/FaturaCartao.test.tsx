import { fireEvent, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { amostraFatura } from '../test/amostraFatura'
import { MemoryRouter } from 'react-router'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import * as cartao from '../dados/faturaCartao'
import FaturaCartao from './FaturaCartao'

vi.mock('../dados/faturaCartao')
vi.mock('../dados/contasPagar', () => ({
  listarFornecedores: () => Promise.resolve([{ id: 'f1', nome: 'Boa Viagem', cnpj: null, categoria_id: null, ativo: true }]),
}))
vi.mock('../dados/cadastros', () => ({
  listarCategoriasGasto: () => Promise.resolve(['Combustível', 'Mecânica', 'Produtos', 'Água e limpeza', 'Estacionamento']
    .map((nome, i) => ({ id: `c${i}`, nome, ordem: i, ativa: true, uso: 'mes', codigo: null }))),
  listarVans: () => Promise.resolve([{ id: 'v1', nome: 'Van 1', placa: null, ativa: true, vencimento_licenciamento: null }]),
}))
const m = vi.mocked(cartao)

const amostra = () => new File([amostraFatura() as BlobPart], 'fatura.xlsx')

beforeEach(() => {
  vi.resetAllMocks()
  m.historicoDespesas.mockResolvedValue([])
  m.listarFaturasCartao.mockResolvedValue([])
  m.importarFaturaCartao.mockResolvedValue('fc1')
})

async function subir() {
  render(<MemoryRouter><FaturaCartao /></MemoryRouter>)
  fireEvent.change(await screen.findByLabelText('Mês da fatura'), { target: { value: '2026-11' } })
  fireEvent.change(screen.getByLabelText('Vencimento'), { target: { value: '2026-12-10' } })
  await userEvent.upload(screen.getByLabelText('Planilha (.xlsx)'), amostra())
  return screen.findByRole('heading', { name: /Conferência/ })
}

describe('Fatura do cartão (U24)', () => {
  it('lê a amostra, sugere fornecedor e categoria, mostra D − C e salva tudo de uma vez', async () => {
    await subir()
    expect(screen.getByText('Total D R$ 1.024,70 − Total C R$ 59,90 = R$ 964,80')).toBeInTheDocument()
    expect(screen.getByText('parcela 2/4')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Salvar fatura' }))
    expect(m.importarFaturaCartao).toHaveBeenCalledTimes(1)
    const [mes, venc, linhas, confirmar] = m.importarFaturaCartao.mock.calls[0]
    expect([mes, venc, confirmar]).toEqual(['2026-11-01', '2026-12-10', false])
    expect(linhas).toHaveLength(7)
    expect(linhas[0]).toMatchObject({ descricao: 'POSTO BOA VIAGEM', fornecedor_id: 'f1', categoria_id: 'c0', van_id: null, cd: 'D' })
    expect(linhas[1]).toMatchObject({ categoria_id: 'c1' })
    expect(linhas[4]).toMatchObject({ descricao: 'ESTORNO MERCADO EXEMPLO', cd: 'C', valor: 59.9 })
    expect(await screen.findByRole('button', { name: 'Baixar planilha para o contador' })).toBeInTheDocument()
  })

  it('fatura do mesmo mês já importada pede confirmação', async () => {
    m.listarFaturasCartao.mockResolvedValue([
      { id: 'x', mes: '2026-11-01', vencimento: '2026-12-10', total: 10, pago_em: null, forma_pagamento: null },
    ])
    await subir()
    await userEvent.click(screen.getByRole('button', { name: 'Salvar fatura' }))
    expect(screen.getByRole('alert')).toHaveTextContent('já foi importada')
    expect(m.importarFaturaCartao).not.toHaveBeenCalled()
    await userEvent.click(screen.getByRole('checkbox'))
    await userEvent.click(screen.getByRole('button', { name: 'Salvar fatura' }))
    expect(m.importarFaturaCartao.mock.calls[0][3]).toBe(true)
  })
})
