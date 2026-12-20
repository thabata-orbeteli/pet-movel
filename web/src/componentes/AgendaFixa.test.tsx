import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import * as agenda from '../dados/agendaFixa'
import * as encaixe from '../dados/encaixe'
import * as enderecos from '../dados/enderecos'
import * as planejamento from '../dados/planejamento'
import type { Posicao } from '../lib/agendaFixa'
import { somarDias } from '../lib/planejamento'
import { hojeISO } from '../lib/prestadores'
import AgendaFixa from './AgendaFixa'

vi.mock('../dados/agendaFixa')
vi.mock('../dados/encaixe')
vi.mock('../dados/enderecos')
vi.mock('../dados/planejamento')
const a = vi.mocked(agenda)
const e = vi.mocked(encaixe)
const p = vi.mocked(planejamento)
const en = vi.mocked(enderecos)

const hoje = hojeISO()
const vigente: Posicao = {
  id: 'r1', frequencia: 'quinzenal', quinzena: 'AC', semana_do_mes: null, dia_semana: 2, van_id: 'v1', posicao: 3,
  janela_inicio: null, janela_fim: null, vigencia_inicio: somarDias(hoje, -30), vigencia_fim: null, van: { nome: 'Van 1' },
  endereco_id: null, endereco_avulso: null, endereco: null,
  itens: [{ pet_id: 'pet1', servico_id: 's1', pet: { nome: 'Thor' }, servico: { nome: 'Banho' } }],
}
const encerrada: Posicao = {
  ...vigente, id: 'r0', frequencia: 'semanal', quinzena: null, dia_semana: 5,
  vigencia_inicio: somarDias(hoje, -90), vigencia_fim: somarDias(hoje, -30),
}

beforeEach(() => {
  vi.resetAllMocks()
  a.listarPosicoes.mockResolvedValue([vigente, encerrada])
  a.dadosReaisDesde.mockResolvedValue(null)
  a.criarPosicao.mockResolvedValue('r2')
  a.mudarPosicao.mockResolvedValue('r3')
  a.trocarQuinzena.mockResolvedValue('r4')
  a.encerrarPosicao.mockResolvedValue()
  a.buscarMensal.mockResolvedValue({ registro: null })
  a.ligarMensal.mockResolvedValue()
  a.desligarMensal.mockResolvedValue()
  e.listarVans.mockResolvedValue([{ id: 'v1', nome: 'Van 1' }, { id: 'v2', nome: 'Van 2' }])
  p.listarPetsCliente.mockResolvedValue([{ id: 'pet1', nome: 'Thor', porte: 'P' }])
  p.listarServicosAtivos.mockResolvedValue([{ id: 's1', nome: 'Banho' }, { id: 's2', nome: 'Tosa' }])
  en.enderecoDoCadastro.mockResolvedValue('Rua de Casa, 1')
  en.listarEnderecosExtras.mockResolvedValue([{
    id: 'e1', cliente_id: 'c1', nome: 'Escritório', condominio_id: null, torre: null, apto: null, cep: null,
    rua: 'Rua do Escritório', numero: '10', bairro: 'Centro', cidade: 'Santo André', recado_equipe: null, ativo: true,
  }])
})

const abrir = () => render(<AgendaFixa clienteId="c1" />)

async function escolher(rotulo: string, opcao: string, dentro: HTMLElement = document.body) {
  const u = userEvent.setup()
  await u.click(within(dentro).getByRole('combobox', { name: rotulo }))
  await u.click(await screen.findByRole('option', { name: new RegExp(opcao) }))
}

const posicao = () => screen.findByRole('listitem', { name: /Posição Quinzenal/ })

describe('Agenda fixa na ficha do cliente', () => {
  it('lista as vigentes e mostra as encerradas sob demanda', async () => {
    const u = userEvent.setup()
    abrir()
    const item = await posicao()
    expect(item).toHaveTextContent('Quinzenal · semanas A e C · terça · Van 1 sugerida · 3º da lista')
    expect(item).toHaveTextContent('Thor: Banho')
    expect(screen.queryByText(/^Semanal · sexta/)).not.toBeInTheDocument()
    await u.click(screen.getByRole('button', { name: 'Ver encerradas (1)' }))
    expect(screen.getByText(/^Semanal · sexta/)).toBeInTheDocument()
    expect(a.listarPosicoes).toHaveBeenCalledWith('c1')
  })

  it('cria posição nova com o pet do cliente e recarrega', async () => {
    const u = userEvent.setup()
    abrir()
    await posicao()
    await u.click(screen.getByRole('button', { name: '+ Nova posição' }))
    const form = await screen.findByRole('form', { name: 'Nova posição' })
    await waitFor(() => expect(within(form).getByRole('combobox', { name: 'Pet 1' })).toHaveValue('Thor (P)'))
    await escolher('Frequência', 'Semanal', form)
    await escolher('Dia da semana', 'Quinta', form)
    await escolher('Van sugerida', 'Van 2', form)
    fireEvent.change(within(form).getByLabelText('A partir de'), { target: { value: somarDias(hoje, 7) } })
    await u.click(within(form).getByRole('button', { name: 'Criar posição' }))
    await waitFor(() =>
      expect(a.criarPosicao).toHaveBeenCalledWith('c1', {
        frequencia: 'semanal', quinzena: null, semana_do_mes: null, dia_semana: 4, van_id: 'v2', posicao: 99,
        janela_inicio: null, janela_fim: null, endereco_id: null, endereco_avulso: null,
      }, somarDias(hoje, 7), [{ pet_id: 'pet1', servico_id: 's1' }]),
    )
    expect(await screen.findByRole('status')).toHaveTextContent('Posição criada')
    expect(a.listarPosicoes).toHaveBeenCalledTimes(2)
  })

  it('recusa data no passado em português, sem chamar o banco', async () => {
    const u = userEvent.setup()
    abrir()
    await posicao()
    await u.click(screen.getByRole('button', { name: '+ Nova posição' }))
    const form = await screen.findByRole('form', { name: 'Nova posição' })
    await escolher('Frequência', 'Semanal', form)
    await escolher('Dia da semana', 'Quinta', form)
    await escolher('Van sugerida', 'Van 1', form)
    fireEvent.change(within(form).getByLabelText('A partir de'), { target: { value: somarDias(hoje, -1) } })
    await u.click(within(form).getByRole('button', { name: 'Criar posição' }))
    expect(await within(form).findByRole('alert')).toHaveTextContent('A data de início não pode ser no passado.')
    expect(a.criarPosicao).not.toHaveBeenCalled()
  })

  it('muda o dia mandando só o que mudou', async () => {
    const u = userEvent.setup()
    abrir()
    await u.click(within(await posicao()).getByRole('button', { name: 'Mudar' }))
    await u.click(within(screen.getByRole('group', { name: 'O que muda?' })).getByRole('button', { name: 'Van' }))
    const form = await screen.findByRole('form', { name: 'Mudar a van' })
    // só o campo escolhido aparece
    expect(within(form).queryByLabelText(/Dia da semana/)).not.toBeInTheDocument()
    expect(within(form).queryByText('Pets e serviços')).not.toBeInTheDocument()
    await escolher('Van sugerida', 'Van 2', form)
    expect(within(form).getByLabelText('Antes e depois')).toHaveTextContent(/Fica:.*Van 2 sugerida/)
    fireEvent.change(within(form).getByLabelText('Vale a partir de'), { target: { value: somarDias(hoje, 14) } })
    await u.click(within(form).getByRole('button', { name: 'Confirmar' }))
    await waitFor(() => expect(a.mudarPosicao).toHaveBeenCalledWith('r1', somarDias(hoje, 14), { van_id: 'v2' }, null))
    expect(await screen.findByRole('status')).toHaveTextContent('Posição mudada a partir de')
    expect(a.listarPosicoes).toHaveBeenCalledTimes(2)
  })

  it('muda o endereço da posição (Thábata 16/12: cliente atendido sempre em outro endereço)', async () => {
    const u = userEvent.setup()
    abrir()
    await u.click(within(await posicao()).getByRole('button', { name: 'Mudar' }))
    await u.click(within(screen.getByRole('group', { name: 'O que muda?' })).getByRole('button', { name: 'Endereço' }))
    const form = await screen.findByRole('form', { name: 'Mudar o endereço' })
    expect(within(form).queryByLabelText(/Dia da semana/)).not.toBeInTheDocument()
    await escolher('Endereço', 'Escritório', form)
    expect(within(form).getByLabelText('Antes e depois')).toHaveTextContent(/Fica:.*em Escritório/)
    fireEvent.change(within(form).getByLabelText('Vale a partir de'), { target: { value: somarDias(hoje, 7) } })
    await u.click(within(form).getByRole('button', { name: 'Confirmar' }))
    await waitFor(() => expect(a.mudarPosicao).toHaveBeenCalledWith('r1', somarDias(hoje, 7),
      { endereco_id: 'e1', endereco_avulso: null }, null))
  })

  it('endereço digitado vazio é recusado', async () => {
    const u = userEvent.setup()
    abrir()
    await u.click(within(await posicao()).getByRole('button', { name: 'Mudar' }))
    await u.click(within(screen.getByRole('group', { name: 'O que muda?' })).getByRole('button', { name: 'Endereço' }))
    const form = await screen.findByRole('form', { name: 'Mudar o endereço' })
    await escolher('Endereço', 'Digitar outro endereço', form)
    await u.click(within(form).getByRole('button', { name: 'Confirmar' }))
    expect(await within(form).findByRole('alert')).toHaveTextContent('Digite o endereço.')
    expect(a.mudarPosicao).not.toHaveBeenCalled()
  })

  it('mostra o erro do banco ao mudar', async () => {
    a.mudarPosicao.mockRejectedValue(new Error('A mudança "para sempre" vale de hoje em diante'))
    const u = userEvent.setup()
    abrir()
    await u.click(within(await posicao()).getByRole('button', { name: 'Mudar' }))
    await u.click(within(screen.getByRole('group', { name: 'O que muda?' })).getByRole('button', { name: 'Outra coisa (frequência, horário)' }))
    const form = await screen.findByRole('form', { name: 'Mudar outra coisa' })
    await escolher('Van sugerida', 'Van 2', form)
    await u.click(within(form).getByRole('button', { name: 'Confirmar' }))
    expect(await within(form).findByRole('alert')).toHaveTextContent('vale de hoje em diante')
  })

  it('troca a quinzena a partir de uma data', async () => {
    const u = userEvent.setup()
    abrir()
    await u.click(within(await posicao()).getByRole('button', { name: 'Mudar' }))
    await u.click(within(screen.getByRole('group', { name: 'O que muda?' })).getByRole('button', { name: 'Quinzena' }))
    const form = await screen.findByRole('form', { name: 'Trocar para semanas B e D' })
    expect(within(form).getByText('Passa para as semanas B e D.')).toBeInTheDocument()
    await u.click(within(form).getByRole('button', { name: 'Trocar para semanas B e D' }))
    await waitFor(() => expect(a.trocarQuinzena).toHaveBeenCalledWith('r1', hoje))
    expect(await screen.findByRole('status')).toHaveTextContent('Quinzena trocada para semanas B e D')
    expect(a.listarPosicoes).toHaveBeenCalledTimes(2)
  })

  it('encerra; data no passado é recusada', async () => {
    const u = userEvent.setup()
    abrir()
    await u.click(within(await posicao()).getByRole('button', { name: 'Encerrar' }))
    const form = await screen.findByRole('form', { name: 'Encerrar posição' })
    const data = within(form).getByLabelText('Sem visitas a partir de')
    fireEvent.change(data, { target: { value: somarDias(hoje, -2) } })
    await u.click(within(form).getByRole('button', { name: 'Encerrar posição' }))
    expect(await within(form).findByRole('alert')).toHaveTextContent('A data não pode ser no passado.')
    expect(a.encerrarPosicao).not.toHaveBeenCalled()

    fireEvent.change(data, { target: { value: somarDias(hoje, 3) } })
    await u.click(within(form).getByRole('button', { name: 'Encerrar posição' }))
    await waitFor(() => expect(a.encerrarPosicao).toHaveBeenCalledWith('r1', somarDias(hoje, 3)))
    expect(await screen.findByRole('status')).toHaveTextContent('Posição encerrada')
  })

  it('com dados reais desde uma data passada, encerra nessa data (16/12)', async () => {
    const u = userEvent.setup()
    a.dadosReaisDesde.mockResolvedValue(somarDias(hoje, -10))
    abrir()
    await u.click(within(await posicao()).getByRole('button', { name: 'Encerrar' }))
    const form = await screen.findByRole('form', { name: 'Encerrar posição' })
    const data = within(form).getByLabelText('Sem visitas a partir de')
    await waitFor(() => expect(data).toHaveAttribute('min', somarDias(hoje, -10)))
    fireEvent.change(data, { target: { value: somarDias(hoje, -12) } })
    await u.click(within(form).getByRole('button', { name: 'Encerrar posição' }))
    expect(await within(form).findByRole('alert')).toHaveTextContent('A data não pode ser no passado.')
    fireEvent.change(data, { target: { value: somarDias(hoje, -5) } })
    await u.click(within(form).getByRole('button', { name: 'Encerrar posição' }))
    await waitFor(() => expect(a.encerrarPosicao).toHaveBeenCalledWith('r1', somarDias(hoje, -5)))
  })
})

describe('Agenda fixa · mensal sem dia fixo', () => {
  it('passa o cliente a mensal a partir de uma data', async () => {
    const u = userEvent.setup()
    render(<AgendaFixa clienteId="c1" />)
    await u.click(await screen.findByRole('button', { name: '+ Mensal sem dia fixo' }))
    const form = screen.getByRole('form', { name: 'Passar a mensal sem dia fixo' })
    fireEvent.change(within(form).getByLabelText('Entra na lista a partir de'), { target: { value: '2027-01-01' } })
    await u.click(within(form).getByRole('button', { name: 'Passar a mensal' }))
    await waitFor(() => expect(a.ligarMensal).toHaveBeenCalledWith('c1', '2027-01-01'))
  })

  it('mostra a próxima vez e deixa de ser mensal', async () => {
    const u = userEvent.setup()
    a.buscarMensal.mockResolvedValue({ registro: { id: 'm1', inicio: '2027-01-01', ativo: true, vence: '2027-01-01' } })
    render(<AgendaFixa clienteId="c1" />)
    expect(await screen.findByText(/Volta para Pendências a partir de 01\/01\/2027/)).toBeInTheDocument()
    await u.click(screen.getByRole('button', { name: 'Deixar de ser mensal' }))
    await waitFor(() => expect(a.desligarMensal).toHaveBeenCalledWith('m1'))
  })
})
