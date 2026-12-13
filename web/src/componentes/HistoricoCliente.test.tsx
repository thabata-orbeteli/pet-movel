import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import * as dados from '../dados/historico'
import HistoricoCliente from './HistoricoCliente'

vi.mock('../dados/historico', () => ({
  TAMANHO_HISTORICO: 2,
  idsDoCliente: vi.fn(),
  buscarLogCliente: vi.fn(),
  buscarNomesHistorico: vi.fn(),
}))
const m = vi.mocked(dados)

const upd = (id: number, campo: string, antigo: string, novo: string, quando: string) => ({
  id, tabela: 'cliente', registro_id: 'c1', operacao: 'UPDATE' as const, campo,
  valor_antigo: antigo, valor_novo: novo, usuario_id: 'u1', quando,
})

beforeEach(() => {
  vi.resetAllMocks()
  m.idsDoCliente.mockResolvedValue([])
  m.buscarNomesHistorico.mockResolvedValue({ autores: new Map([['u1', 'Carlos']]), cadastros: new Map() })
})

describe('HistoricoCliente', () => {
  it('mostra as alterações e busca mais ao clicar em Ver mais', async () => {
    m.buscarLogCliente
      .mockResolvedValueOnce([
        upd(3, 'torre', '1', '2', '2026-12-02T17:05:00Z'),
        upd(2, 'apto', '5', '6', '2026-12-02T16:00:00Z'),
      ])
      .mockResolvedValueOnce([upd(1, 'bairro', 'a', 'b', '2026-12-01T12:00:00Z')])
    render(<HistoricoCliente clienteId="c1" />)
    expect(await screen.findByText('Carlos alterou o Cliente: Torre / Quadra de "1" para "2"')).toBeInTheDocument()
    expect(screen.getByText('02/12/2026 às 14:05')).toBeInTheDocument()

    await userEvent.setup().click(screen.getByRole('button', { name: 'Ver mais' }))
    expect(await screen.findByText('Carlos alterou o Cliente: Bairro de "a" para "b"')).toBeInTheDocument()
    expect(m.buscarLogCliente).toHaveBeenLastCalledWith('c1', [], 2)
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Ver mais' })).not.toBeInTheDocument())
  })

  it('avisa quando não há alterações', async () => {
    m.buscarLogCliente.mockResolvedValue([])
    render(<HistoricoCliente clienteId="c1" />)
    expect(await screen.findByText('Nenhuma alteração registrada ainda.')).toBeInTheDocument()
  })

  it('mostra o erro em português', async () => {
    m.buscarLogCliente.mockRejectedValue(new Error('Você não tem permissão para isso.'))
    render(<HistoricoCliente clienteId="c1" />)
    expect(await screen.findByRole('alert')).toHaveTextContent('Você não tem permissão para isso.')
  })
})
