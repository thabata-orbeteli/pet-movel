import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import * as retirada from '../dados/retirada'
import BotaoRecibo from './BotaoRecibo'

vi.mock('../dados/retirada')
const base = {
  numero: 14, valor: 3500, mes: '2026-11-01', socio: { nome: 'Ana', cpf: null },
  empresa: { nome: 'Empresa', razao_social: null, cnpj: null, endereco: null, cidade: null }, anterior: null,
}

describe('BotaoRecibo (U34)', () => {
  beforeEach(() => {
    URL.createObjectURL = vi.fn(() => 'blob:x')
    URL.revokeObjectURL = vi.fn()
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})
  })

  it('baixa o PDF com o número', async () => {
    vi.mocked(retirada.gerarReciboDistribuicao).mockResolvedValue(base)
    render(<BotaoRecibo mes="2026-11-01" socioId="s1" nome="Ana" />)
    await userEvent.click(screen.getByRole('button', { name: /Recibo de distribuição/ }))
    expect(await screen.findByRole('status')).toHaveTextContent('Recibo nº 014 baixado.')
    expect(retirada.gerarReciboDistribuicao).toHaveBeenCalledWith('2026-11-01', 's1')
  })

  it('valor mudou: avisa que o recibo anterior não vale mais', async () => {
    vi.mocked(retirada.gerarReciboDistribuicao).mockResolvedValue({ ...base, anterior: { numero: 12, valor: 4000 } })
    render(<BotaoRecibo mes="2026-11-01" socioId="s1" nome="Ana" />)
    await userEvent.click(screen.getByRole('button', { name: /Recibo de distribuição/ }))
    expect(await screen.findByRole('status')).toHaveTextContent('O nº 012 (R$ 4.000,00) não vale mais')
  })

  it('erro do banco aparece', async () => {
    vi.mocked(retirada.gerarReciboDistribuicao).mockRejectedValue(new Error('Digite o número do primeiro recibo'))
    render(<BotaoRecibo mes="2026-11-01" socioId="s1" nome="Ana" />)
    await userEvent.click(screen.getByRole('button', { name: /Recibo de distribuição/ }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Digite o número do primeiro recibo')
  })
})
