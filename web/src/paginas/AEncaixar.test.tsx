import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import * as encaixe from '../dados/encaixe'
import * as planejamento from '../dados/planejamento'
import * as precos from '../dados/precos'
import { hojeISO } from '../lib/prestadores'
import { proximoDiaDaSemana } from '../lib/encaixe'
import { segundaDaSemana } from '../lib/frequencia'
import AEncaixar from './AEncaixar'

vi.mock('../dados/encaixe')
vi.mock('../dados/planejamento')
vi.mock('../dados/clientes', async (o) => ({ ...(await o<object>()), lerObservacaoCliente: async () => null, salvarObservacaoCliente: async () => {} }))
vi.mock('../dados/precos')
// U64: cliente sem outros endereços (a lista de endereço do dia só mostra o do cadastro)
vi.mock('../dados/enderecos', () => ({ listarEnderecosExtras: async () => [], enderecoDoCadastro: async () => null }))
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
  e.listarMensaisNaVez.mockResolvedValue([])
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

    await u.click(screen.getByRole('button', { name: '+ Novo pedido' }))
    await escolher('Cliente', 'Juliana')
    await u.type(screen.getByLabelText('O que o cliente pediu'), 'banho semana que vem')
    await u.click(screen.getByRole('button', { name: 'Anotar pedido' }))
    await waitFor(() => expect(e.criarPedido).toHaveBeenCalledWith('c1', 'banho semana que vem'))
    expect(await screen.findByText('Pedido anotado.')).toBeInTheDocument()
  })

  it('busca rápida (17/12): mostra só o pedido do cliente procurado', async () => {
    const u = userEvent.setup()
    e.listarPedidosAbertos.mockResolvedValue([pedido, { ...pedido, id: 'pd2', cliente_id: 'c2', cliente: { ...pedido.cliente, nome: 'Marcos' } }])
    abrir()
    await screen.findByRole('article', { name: 'Pedido de Marcos' })
    await u.type(screen.getByRole('searchbox', { name: 'Buscar cliente nas Pendências' }), 'julia')
    expect(screen.getByRole('article', { name: 'Pedido de Juliana' })).toBeInTheDocument()
    expect(screen.queryByRole('article', { name: 'Pedido de Marcos' })).toBeNull()
    expect(screen.getByRole('heading', { name: 'Pedidos abertos · 1 de 2' })).toBeInTheDocument()
    await u.clear(screen.getByRole('searchbox', { name: 'Buscar cliente nas Pendências' }))
    await u.type(screen.getByRole('searchbox', { name: 'Buscar cliente nas Pendências' }), 'zzz')
    expect(screen.getByText('Nenhum pedido com esse nome.')).toBeInTheDocument()
  })

  it('encaixe: valor mudado ao agendar vira o preço do pet a partir do dia (17/12)', async () => {
    const u = userEvent.setup()
    p.precoDoDia.mockResolvedValue(70)
    vi.mocked(precos).guardarValoresDigitados.mockResolvedValue()
    abrir()
    await u.click(await screen.findByRole('button', { name: 'Encaixar' }))
    const form = await screen.findByRole('form', { name: 'Encaixar pedido' })
    const campo = within(form).getByLabelText('Valor 1')
    await waitFor(() => expect(campo).toHaveValue('R$ 70,00'))
    await u.clear(campo)
    await u.type(campo, '80')
    await escolher('Van', 'Van 2')
    await u.click(within(form).getByRole('button', { name: 'Encaixar' }))
    await waitFor(() => expect(vi.mocked(precos).guardarValoresDigitados).toHaveBeenCalledWith(hojeISO(), [expect.objectContaining({ pet: 'pet1', servico: 's1', valor: 80 })]))
    expect(e.encaixarUmaVez).toHaveBeenCalled()
  })

  it('não anota pedido sem cliente', async () => {
    const u = userEvent.setup()
    abrir()
    await screen.findByRole('article', { name: 'Pedido de Juliana' })
    await u.click(screen.getByRole('button', { name: '+ Novo pedido' }))
    await u.click(screen.getByRole('button', { name: 'Anotar pedido' }))
    expect(await screen.findByRole('alert')).toHaveTextContent(/cliente/i)
    expect(e.criarPedido).not.toHaveBeenCalled()
  })

  it('encaixa só uma vez e oferece o link da Agenda', async () => {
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
        itens: [{ pet_id: 'pet1', servico_id: 's1' }], endereco_id: null, endereco_avulso: null, observacao_dia: null,
      }),
    )
    expect(await screen.findByRole('link', { name: 'Ver na Agenda' })).toHaveAttribute('href', `/admin?dia=${hojeISO()}`)
  })

  it('U102: fixo sem letras: o primeiro banho num domingo é recusado', async () => {
    const u = userEvent.setup()
    abrir()
    await u.click(await screen.findByRole('button', { name: 'Encaixar' }))
    const form = await screen.findByRole('form', { name: 'Encaixar pedido' })
    await waitFor(() => expect(within(form).getByRole('combobox', { name: 'Pet 1' })).toHaveValue('Paçoca (P)'))
    await u.click(within(form).getByRole('combobox', { name: 'Como encaixar' }))
    await u.click(await screen.findByRole('option', { name: 'Fixo' }))
    await escolher('Frequência', 'Quinzenal')
    expect(within(form).queryByRole('combobox', { name: 'Quinzena' })).not.toBeInTheDocument()
    expect(within(form).queryByRole('combobox', { name: 'Dia da semana' })).not.toBeInTheDocument()
    const domingo = (() => { const s = proximoDiaDaSemana(hojeISO(), 6); const x = new Date(`${s}T12:00:00Z`); x.setUTCDate(x.getUTCDate() + 1); return x.toISOString().slice(0, 10) })()
    fireEvent.change(within(form).getByLabelText('Primeiro banho em'), { target: { value: domingo } })
    await u.click(within(form).getByRole('button', { name: 'Encaixar como fixo' }))
    expect(await screen.findByRole('alert')).toHaveTextContent(/segunda a sábado/)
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
    const sexta = proximoDiaDaSemana(hojeISO(), 5)
    fireEvent.change(within(form).getByLabelText('Primeiro banho em'), { target: { value: sexta } })
    expect(within(form).getByLabelText('Próximas datas')).toHaveTextContent('Sexta, de 2 em 2 semanas')

    await u.click(within(form).getByRole('button', { name: 'Encaixar como fixo' }))
    await waitFor(() => expect(e.encaixarFixo).toHaveBeenCalledTimes(1))
    expect(e.encaixarFixo.mock.calls[0][1]).toMatchObject({
      frequencia: 'quinzenal', quinzena: null, intervalo_semanas: 2, data_base: segundaDaSemana(sexta), vigencia_inicio: sexta,
      semana_do_mes: null, dia_semana: 5, van_id: null, posicao: 99,
      itens: [{ pet_id: 'pet1', servico_id: 's1' }],
    })
  })

  it('cancela o pedido', async () => {
    const u = userEvent.setup()
    abrir()
    await u.click(await screen.findByRole('button', { name: 'Cancelar pedido' }))
    await waitFor(() => expect(e.cancelarPedido).toHaveBeenCalledWith('pd1'))
  })

describe('A encaixar · mensais sem dia fixo', () => {
  const mensal: encaixe.MensalNaVez = {
    id: 'm1', cliente_id: 'c2', ultimo: '2026-10-02', vence: '2026-11-01', atrasado: true,
    cliente: { nome: 'Marta', torre: null, apto: null, bairro: 'Jardim', condominio: null },
  }
  beforeEach(() => {
    e.listarPedidosAbertos.mockResolvedValue([])
    e.listarMensaisNaVez.mockResolvedValue([mensal])
    e.pularMesMensal.mockResolvedValue('2027-01-01')
    e.encaixarMensal.mockResolvedValue('a2')
  })

  it('mostra o mensal atrasado com o último atendimento', async () => {
    abrir()
    const card = await screen.findByRole('article', { name: 'Mensal Marta' })
    expect(within(card).getByText('Atrasado: era para novembro de 2026')).toBeInTheDocument()
    expect(within(card).getByText('Último atendimento em 02/10/2026')).toBeInTheDocument()
  })

  it('pula este mês', async () => {
    const u = userEvent.setup()
    abrir()
    await u.click(await screen.findByRole('button', { name: 'Pular este mês' }))
    await waitFor(() => expect(e.pularMesMensal).toHaveBeenCalledWith('m1'))
    expect(await screen.findByText(/Marta pulou este mês. A próxima vez é em janeiro de 2027/)).toBeInTheDocument()
  })

  it('desde o dia 15: os do mês que vem ficam num grupo à parte e o encaixe abre no mês deles', async () => {
    const u = userEvent.setup()
    const h = hojeISO()
    const vence = new Date(Date.UTC(Number(h.slice(0, 4)), Number(h.slice(5, 7)), 1)).toISOString().slice(0, 10)
    e.listarMensaisNaVez.mockResolvedValue([{ ...mensal, ultimo: h, vence, atrasado: false }])
    abrir()
    const grupo = await screen.findByRole('region', { name: 'Mensais do mês que vem' })
    expect(screen.getByRole('heading', { name: 'Mensais sem dia fixo · 0' })).toBeInTheDocument()
    expect(screen.getByText('Nenhum mensal faltando neste mês.')).toBeInTheDocument()
    expect(within(grupo).getByRole('button', { name: /^Pular / })).not.toHaveTextContent('este mês')
    await u.click(within(grupo).getByRole('button', { name: 'Encaixar' }))
    expect((within(grupo).getByLabelText('Dia') as HTMLInputElement).value.slice(0, 7)).toBe(vence.slice(0, 7))
  })

  it('encaixa só uma vez, sem perguntar se é fixo', async () => {
    const u = userEvent.setup()
    abrir()
    const card = await screen.findByRole('article', { name: 'Mensal Marta' })
    await u.click(within(card).getByRole('button', { name: 'Encaixar' }))
    const form = await screen.findByRole('form', { name: 'Encaixar pedido' })
    expect(within(form).queryByRole('combobox', { name: 'Como encaixar' })).not.toBeInTheDocument()
    await waitFor(() => expect(within(form).getByRole('combobox', { name: 'Pet 1' })).toHaveValue('Paçoca (P)'))
    await escolher('Van', 'Van 1')
    await u.click(within(form).getByRole('button', { name: 'Encaixar' }))
    await waitFor(() =>
      expect(e.encaixarMensal).toHaveBeenCalledWith('c2', {
        data: hojeISO(), van_id: 'v1', janela_inicio: null, janela_fim: null,
        itens: [{ pet_id: 'pet1', servico_id: 's1' }], endereco_id: null, endereco_avulso: null, observacao_dia: null,
      }),
    )
    expect(e.encaixarUmaVez).not.toHaveBeenCalled()
  })
})
})
