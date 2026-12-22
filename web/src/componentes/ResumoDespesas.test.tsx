import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import ResumoDespesas from './ResumoDespesas'
import * as dados from '../dados/resumoDespesas'

vi.mock('../dados/resumoDespesas')
const d = vi.mocked(dados)

describe('Despesas do mês (U108)', () => {
  beforeEach(() => {
    d.carregarResumoDespesas.mockResolvedValue({
      mes: '2026-12-01', anterior: '2026-11-01', retirada: 9000, retirada_anterior: null,
      linhas: [
        { grupo: 'Prestadores', categoria: 'Diárias, horas, comissões e extras', valor: 300, anterior: 200 },
        { grupo: 'Contas e boletos', categoria: 'Contador', valor: 100, anterior: 150 },
        { grupo: 'Caixa das vans', categoria: 'Vans › Combustível', valor: 100, anterior: 100 },
      ],
    })
  })

  it('mostra os 4 números, a tabela por grupo com link e as retiradas fora do total', async () => {
    const u = userEvent.setup()
    render(<MemoryRouter><ResumoDespesas mes="2026-12-01" /></MemoryRouter>)
    const tabela = await screen.findByRole('table', { name: 'Para onde foi o dinheiro' })
    expect(d.carregarResumoDespesas).toHaveBeenCalledWith('2026-12-01')
    expect(screen.getByText('Total de saídas', { selector: 'dt' }).parentElement).toHaveTextContent(/R\$\s?500,00.*▲ R\$\s?50,00 vs novembro/)
    const contas = within(tabela).getByRole('row', { name: /Contas e boletos/ })
    expect(contas).toHaveTextContent('20%')
    expect(contas).toHaveTextContent('▼')
    expect(within(contas).getByRole('link', { name: 'Despesas' })).toHaveAttribute('href', '/admin/despesas')
    expect(within(tabela).queryByText('Contador')).not.toBeInTheDocument()
    await u.click(within(tabela).getByRole('button', { name: /Contas e boletos/ }))
    expect(within(tabela).getByText('Contador')).toBeInTheDocument()
    expect(within(tabela).getByRole('row', { name: /Total de saídas/ })).toHaveTextContent(/500,00.*100%.*450,00/)
    expect(screen.getByText(/retiradas dos sócios/)).toHaveTextContent('9.000,00')
  })
})
