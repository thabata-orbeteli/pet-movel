import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import * as encaixe from '../dados/encaixe'
import * as planejamento from '../dados/planejamento'
import { hojeISO } from '../lib/prestadores'
import AEncaixar from './AEncaixar'

vi.mock('../dados/encaixe')
vi.mock('../dados/planejamento')
const e = vi.mocked(encaixe)
const p = vi.mocked(planejamento)

const pedido: encaixe.PedidoAberto = {
  id: 'pd1', cliente_id: 'c1', pedido: 'quer vir quinzenal às sextas', data_pedido: '2020-01-01',
  cliente: { nome: 'Juliana', torre: null, apto: null, bairro: 'Centro', condominio: null },
}

beforeEach(() => {
  vi.resetAllMocks()
  e.listarPedidosAbertos.mockResolvedValue([pedido])
  e.listarVans.mockResolvedValue([{ id: 'v1', nome: 'Van 1' }, { id: 'v2', nome: 'Van 2' }])
  e.criarPedido.mockResolvedValue()
  e.cancelarPedido.mockResolvedValue()
  e.encaixarUmaVez.mockResolvedValue('a1')
  e.encaixarFixo.mockResolvedValue('r1')
  p.listarClientesAtivos.mockResolvedValue([
    { id: 'c1', nome: 'Juliana', torre: null, apto: null, bairro: 'Centro', condominio: null },
  ])
  p.listarPetsCliente.mockResolvedValue([{ id: 'pet1', nome: 'Paçoca', porte: 'P' }])
  p.listarServicosAtivos.mockResolvedValue([{ id: 's1', nome: 'Banho' }, { id: 's2', nome: 'Tosa' }])
})

const abrir = () => render(<MemoryRouter><AEncaixar /></MemoryRouter>)

async function escolher(rotulo: string, opcao: string) {
  const u = userEvent.setup()
  await u.click(screen.getByRole('combobox', { name: rotulo }))
  await u.click(await screen.findByRole('option', { name: new RegExp(opcao) }))
}

describe('A encaixar', () => {
  it('lista o pedido com a espera e cria um novo', async () => {
    const u = userEvent.setup()
    abrir()
    const card = await screen.findByRole('article', { name: 'Pedido de Juliana' })
    expect(within(card).getByText(/esperando há \d+ dias/)).toBeInTheDocument()
    expect(within(card).getByText(/quer vir quinzenal/)).toBeInTheDocument()

    await escolher('Cliente', 'Juliana')
    await u.type(screen.getByLabelText('O que o cliente pediu'), 'banho semana que vem')
    await u.click(screen.getByRole('button', { name: 'Anotar pedido' }))
    await waitFor(() => expect(e.criarPedido).toHaveBeenCalledWith('c1', 'banho semana que vem'))
    expect(await screen.findByText('Pedido anotado.')).toBeInTheDocument()
  })

  it('não anota pedido sem cliente', async () => {
    const u = userEvent.setup()
    abrir()
    await screen.findByRole('article', { name: 'Pedido de Juliana' })
    await u.click(screen.getByRole('button', { name: 'Anotar pedido' }))
    expect(await screen.findByRole('alert')).toHaveTextContent(/cliente/i)
    expect(e.criarPedido).not.toHaveBeenCalled()
  })

  it('encaixa só uma vez e oferece o link do planejamento', async () => {
    const u = userEvent.setup()
    abrir()
    await u.click(await screen.findByRole('button', { name: 'Encaixar' }))
    const form = await screen.findByRole('form', { name: 'Encaixar pedido' })
    await waitFor(() => expect(within(form).getByRole('combobox', { name: 'Pet 1' })).toHaveValue('Paçoca (P)'))
    await escolher('Van', 'Van 2')
    await u.click(within(form).getByRole('button', { name: 'Encaixar' }))
    await waitFor(() =>
      expect(e.encaixarUmaVez).toHaveBeenCalledWith(pedido, {
        data: hojeISO(), van_id: 'v2', janela_inicio: null, janela_fim: null,
        itens: [{ pet_id: 'pet1', servico_id: 's1' }],
      }),
    )
    expect(await screen.findByRole('link', { name: 'Ver no planejamento' })).toHaveAttribute('href', `/admin?dia=${hojeISO()}`)
  })

  it('fixo quinzenal sem quinzena mostra erro e não salva', async () => {
    const u = userEvent.setup()
    abrir()
    await u.click(await screen.findByRole('button', { name: 'Encaixar' }))
    const form = await screen.findByRole('form', { name: 'Encaixar pedido' })
    await waitFor(() => expect(within(form).getByRole('combobox', { name: 'Pet 1' })).toHaveValue('Paçoca (P)'))
    await u.click(within(form).getByRole('combobox', { name: 'Como encaixar' }))
    await u.click(await screen.findByRole('option', { name: 'Fixo' }))
    await escolher('Frequência', 'Quinzenal')
    await escolher('Dia da semana', 'Sexta')
    await escolher('Van', 'Van 1')
    await u.click(within(form).getByRole('button', { name: 'Encaixar como fixo' }))
    expect(await screen.findByRole('alert')).toHaveTextContent(/quinzena/i)
    expect(e.encaixarFixo).not.toHaveBeenCalled()
  })

  it('fixo quinzenal completo chama encaixarFixo', async () => {
    const u = userEvent.setup()
    abrir()
    await u.click(await screen.findByRole('button', { name: 'Encaixar' }))
    const form = await screen.findByRole('form', { name: 'Encaixar pedido' })
    await waitFor(() => expect(within(form).getByRole('combobox', { name: 'Pet 1' })).toHaveValue('Paçoca (P)'))
    await u.click(within(form).getByRole('combobox', { name: 'Como encaixar' }))
    await u.click(await screen.findByRole('option', { name: 'Fixo' }))
    await escolher('Frequência', 'Quinzenal')
    await escolher('Quinzena', 'B e D')
    await escolher('Dia da semana', 'Sexta')
    await escolher('Van', 'Van 1')
    await u.click(within(form).getByRole('button', { name: 'Encaixar como fixo' }))
    await waitFor(() => expect(e.encaixarFixo).toHaveBeenCalledTimes(1))
    expect(e.encaixarFixo.mock.calls[0][1]).toMatchObject({
      frequencia: 'quinzenal', quinzena: 'BD', semana_do_mes: null, dia_semana: 5, van_id: 'v1', posicao: 99,
      itens: [{ pet_id: 'pet1', servico_id: 's1' }],
    })
  })

  it('cancela o pedido', async () => {
    const u = userEvent.setup()
    abrir()
    await u.click(await screen.findByRole('button', { name: 'Cancelar pedido' }))
    await waitFor(() => expect(e.cancelarPedido).toHaveBeenCalledWith('pd1'))
  })
})
