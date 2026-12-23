import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import * as dados from '../dados/precos'
import * as pets from '../dados/pets'
import * as agenda from '../dados/agendaFixa'
import PrecosCliente from './PrecosCliente'

vi.mock('../dados/precos')
vi.mock('../dados/pets')
vi.mock('../dados/agendaFixa')
vi.mock('../lib/van', async (orig) => ({ ...(await orig<typeof import('../lib/van')>()), hojeSP: () => '2026-12-16' }))
const m = vi.mocked(dados)

beforeEach(() => {
  vi.resetAllMocks()
  vi.mocked(pets.listarPets).mockResolvedValue([{ id: 'thor', nome: 'Thor' }, { id: 'lulu', nome: 'Lulu' }] as never)
  m.listarServicos.mockResolvedValue([{ id: 'banho', nome: 'Banho', descricao: null, ordem: 1, ativo: true }])
  m.listarPrecosProprios.mockResolvedValue([{
    id: 'p1', servico_id: 'banho', valor: 70, desde: null,
    vigencias: [{ id: 'v1', valor: 75.25, vigencia_inicio: '2999-01-01' }, { id: 'v0', valor: 72, vigencia_inicio: '2000-01-01' }], cliente_id: 'c1', pet_id: 'thor',
    cliente: { nome: 'Ana' }, pet: { nome: 'Thor' }, servico: { nome: 'Banho' },
  }, {
    id: 'p2', servico_id: 'banho', valor: 60, desde: '2026-12-20', vigencias: [], cliente_id: 'c1', pet_id: 'lulu',
    cliente: { nome: 'Ana' }, pet: { nome: 'Lulu' }, servico: { nome: 'Banho' },
  }])
  m.guardarPrecoPet.mockResolvedValue()
  vi.mocked(agenda.dadosReaisDesde).mockResolvedValue('2026-12-01')
})

describe('Preços dos pets na ficha (130002)', () => {
  it('mostra o valor de hoje, o marcado para depois e o que começa mais tarde', async () => {
    render(<PrecosCliente clienteId="c1" />)
    expect(await screen.findByText(/a partir de 01\/01\/2999/)).toBeInTheDocument()
    expect(screen.getByText('72,00', { exact: false })).toBeInTheDocument()
    expect(screen.getByText(/segue a tabela até 20\/12\/2026/)).toBeInTheDocument()
  })

  it('grava o preço de um pet a partir do dia escolhido (padrão hoje); não há "todos os pets"', async () => {
    const u = userEvent.setup()
    render(<PrecosCliente clienteId="c1" />)
    await screen.findByText(/a partir de 01\/01\/2999/)
    await u.type(screen.getByRole('combobox', { name: 'Pet' }), 'lu')
    expect(screen.queryByRole('option', { name: /Todos os pets/ })).not.toBeInTheDocument()
    await u.click(await screen.findByRole('option', { name: /Lulu/ }))
    await u.type(screen.getByRole('combobox', { name: 'Serviço' }), 'ban')
    await u.click(await screen.findByRole('option', { name: /Banho/ }))
    await u.type(screen.getByLabelText('Valor'), '73')
    await u.click(screen.getByRole('button', { name: 'Gravar preço' }))
    await waitFor(() => expect(m.guardarPrecoPet).toHaveBeenCalledWith('lulu', 'banho', 73, '2026-12-16'))
  })

  it('dá para apagar um valor marcado para depois', async () => {
    const u = userEvent.setup()
    m.apagarVigenciaProprio.mockResolvedValue()
    render(<PrecosCliente clienteId="c1" />)
    await u.click(await screen.findByRole('button', { name: 'Apagar o valor de 01/01/2999' }))
    expect(m.apagarVigenciaProprio).not.toHaveBeenCalled()
    await u.click(screen.getByRole('button', { name: 'Apagar' }))
    await waitFor(() => expect(m.apagarVigenciaProprio).toHaveBeenCalledWith('v1'))
  })

  it('voltar para a tabela pergunta antes de apagar; Voltar não apaga', async () => {
    const u = userEvent.setup()
    m.apagarPrecoProprio.mockResolvedValue()
    render(<PrecosCliente clienteId="c1" />)
    await u.click((await screen.findAllByRole('button', { name: 'Voltar para a tabela' }))[0])
    await u.click(screen.getByRole('button', { name: 'Voltar' }))
    expect(m.apagarPrecoProprio).not.toHaveBeenCalled()
    await u.click(screen.getAllByRole('button', { name: 'Voltar para a tabela' })[0])
    await u.click(screen.getByRole('button', { name: 'Apagar' }))
    await waitFor(() => expect(m.apagarPrecoProprio).toHaveBeenCalledTimes(1))
  })

  it('não aceita data antes do início dos dados reais (QA 16/12)', async () => {
    const u = userEvent.setup()
    render(<PrecosCliente clienteId="c1" />)
    await screen.findByText(/a partir de 01\/01\/2999/)
    await waitFor(() => expect(agenda.dadosReaisDesde).toHaveBeenCalled())
    await u.type(screen.getByRole('combobox', { name: 'Pet' }), 'lu')
    await u.click(await screen.findByRole('option', { name: /Lulu/ }))
    await u.type(screen.getByRole('combobox', { name: 'Serviço' }), 'ban')
    await u.click(await screen.findByRole('option', { name: /Banho/ }))
    await u.type(screen.getByLabelText('Valor'), '73')
    fireEvent.change(screen.getByLabelText('A partir de'), { target: { value: '2026-11-20' } })
    await u.click(screen.getByRole('button', { name: 'Gravar preço' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('não pode ser antes de 01/12/2026')
    expect(m.guardarPrecoPet).not.toHaveBeenCalled()
  })
})
