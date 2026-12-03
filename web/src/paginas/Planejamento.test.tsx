import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import * as dados from '../dados/planejamento'
import type { AtendimentoDia, ClienteDia } from '../lib/planejamento'
import Planejamento from './Planejamento'

vi.mock('../dados/planejamento')
const m = vi.mocked(dados)

const DATA = '2026-12-01'
const swiss = { id: 'swiss', nome: 'Swiss Park', bairro: 'Centro', cidade: 'São Bernardo do Campo' }
const cli = (nome: string, apto: string, c: Partial<ClienteDia> = {}): ClienteDia => ({
  id: `c-${nome}`, nome, torre: 'L', apto, rua: null, numero: null, bairro: null, cidade: null, restricao_horario: null,
  condominio: swiss, ...c,
})
const at = (id: string, van: string, ordem: number, cliente: ClienteDia, extra: Partial<AtendimentoDia> = {}): AtendimentoDia => ({
  id, data: DATA, van_id: van, ordem, situacao: 'agendado', janela_inicio: null, janela_fim: null, origem: 'projetado',
  alterado_manualmente: false, hora_no_local: null, hora_iniciado: null, hora_finalizado: null, hora_entregue: null,
  alerta_motivo: null, alerta_em: null, recado_equipe: null, conflito_conferir: false, frequencia: 'semanal', cliente,
  itens: [{ id: `${id}-i`, origem: 'agendado', pet: { id: `${id}-p`, nome: 'Thor', porte: 'P' }, servico: { id: 's', nome: 'Banho' } }],
  ...extra,
})

function dia(extra: Partial<dados.Dia> = {}): dados.Dia {
  return {
    data: DATA,
    vans: [{ id: 'v1', nome: 'Van 1' }, { id: 'v2', nome: 'Van 2' }, { id: 'v3', nome: 'Van 3' }],
    atendimentos: [
      at('a2', 'v1', 2, cli('Renata', '131')),
      at('a1', 'v1', 1, cli('Priscila', '622'), { janela_inicio: '09:00:00', janela_fim: '10:00:00', alterado_manualmente: true }),
      at('a3', 'v1', 3, cli('Carla', '582')),
      at('b1', 'v2', 1, cli('Márcia', '', { condominio: null, bairro: 'Vila Assunção', cidade: 'Santo André' }), {
        alerta_em: '2026-12-01T12:00:00Z', alerta_motivo: 'Cliente não trouxe o pet', hora_no_local: '2026-12-01T11:50:00Z',
      }),
    ],
    escala: [
      { id: 'e1', van_id: 'v1', prestador_id: 'p1', funcao: 'motorista', confirmado_em: '2026-12-01T10:00:00Z' },
      { id: 'e2', van_id: 'v1', prestador_id: 'p2', funcao: 'tosador', confirmado_em: null },
      { id: 'e3', van_id: 'v2', prestador_id: 'p3', funcao: 'motorista', confirmado_em: null },
      { id: 'e4', van_id: 'v2', prestador_id: 'p4', funcao: 'banhista', confirmado_em: null },
    ],
    prestadores: [
      { id: 'p1', nome: 'Rubens', funcao: 'motorista' }, { id: 'p2', nome: 'Leonardo', funcao: 'tosador' },
      { id: 'p3', nome: 'Edemir', funcao: 'motorista' }, { id: 'p4', nome: 'Angélica', funcao: 'banhista' },
    ],
    disponibilidade: [{ prestador_id: 'p2', vem: false, comentario: 'médico' }],
    feriados: [{ id: 'f', nome: 'Aniversário da cidade', abrangencia: 'municipal', cidade: 'SANTO ANDRE' }],
    pedidosAbertos: 4,
    ...extra,
  }
}

beforeEach(() => {
  vi.resetAllMocks()
  m.carregarDia.mockResolvedValue(dia())
  m.projetarAgenda.mockResolvedValue(0)
  m.assinarDia.mockReturnValue(() => {})
  m.moverAtendimento.mockResolvedValue()
  m.mudarSituacao.mockResolvedValue()
  m.salvarEscala.mockResolvedValue()
})

const abrir = () => render(<MemoryRouter initialEntries={[`/admin?dia=${DATA}`]}><Planejamento /></MemoryRouter>)

describe('Planejamento', () => {
  it('mostra as 3 vans com os cards em ordem, a escala e o cabeçalho', async () => {
    abrir()
    const van1 = await screen.findByRole('region', { name: 'Van 1' })
    expect(screen.getByRole('region', { name: 'Van 2' })).toBeInTheDocument()
    expect(screen.getByRole('region', { name: 'Van 3' })).toHaveTextContent('Nenhum atendimento')
    expect(within(van1).getAllByRole('listitem').map((li) => li.getAttribute('aria-label'))).toEqual([
      'Swiss Park L 622 · Priscila', 'Swiss Park L 131 · Renata', 'Swiss Park L 582 · Carla',
    ])
    expect(van1).toHaveTextContent('3 atendimentos · 1 parada · 3 pets')
    expect(van1).toHaveTextContent('9h–10h')
    expect(van1).toHaveTextContent('alterado')
    expect(van1).toHaveTextContent('confirmada pela van')
    expect(within(van1).getByRole('combobox', { name: 'Motorista' })).toHaveValue('Rubens')
    expect(within(van1).getByRole('combobox', { name: 'Banho e tosa' })).toHaveValue('Leonardo')
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Terça, 1 de dezembro')
    expect(screen.getByText(/Semana D do ciclo/)).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /A encaixar/ })).toHaveAttribute('href', '/admin/encaixar')
    expect(screen.getByLabelText('4 pedidos abertos')).toBeInTheDocument()
    expect(m.carregarDia).toHaveBeenCalledWith(DATA)
    expect(m.projetarAgenda).toHaveBeenCalledTimes(1)
    expect(m.assinarDia).toHaveBeenCalledWith(DATA, expect.any(Function))
  })

  it('card em alerta mostra o motivo', async () => {
    abrir()
    const van2 = await screen.findByRole('region', { name: 'Van 2' })
    expect(within(van2).getByRole('alert')).toHaveTextContent('Cliente não trouxe o pet')
  })

  it('botão ↓ chama mover com a posição seguinte', async () => {
    const u = userEvent.setup()
    abrir()
    await u.click(await screen.findByRole('button', { name: 'Descer Swiss Park L 622 · Priscila' }))
    await waitFor(() => expect(m.moverAtendimento).toHaveBeenCalledWith('a1', 'v1', 2))
    expect(screen.getByRole('button', { name: 'Subir Swiss Park L 622 · Priscila' })).toBeDisabled()
  })

  it('mostra aviso de feriado municipal e de "não vem"', async () => {
    abrir()
    expect(await screen.findByText('Feriado em SANTO ANDRE: Aniversário da cidade. Tem parada lá (Van 2).')).toBeInTheDocument()
    expect(screen.getByText('Leonardo está na escala da Van 1, mas marcou que não vem (médico).')).toBeInTheDocument()
  })

  it('cancelar o dia chama a função (sem apagar) e o cancelado fica no fim', async () => {
    const u = userEvent.setup()
    abrir()
    const card = await screen.findByRole('listitem', { name: 'Swiss Park L 131 · Renata' })
    await u.click(within(card).getByRole('button', { name: 'Mais' }))
    await u.click(within(card).getByRole('button', { name: 'Cancelar este dia' }))
    await waitFor(() => expect(m.mudarSituacao).toHaveBeenCalledWith('a2', 'cancelado'))
  })

  it('cancelado aparece riscado no fim e pode ser reativado', async () => {
    const u = userEvent.setup()
    m.carregarDia.mockResolvedValue(dia({ atendimentos: dia().atendimentos.map((a) => (a.id === 'a1' ? { ...a, situacao: 'cancelado' } : a)) }))
    abrir()
    const van1 = await screen.findByRole('region', { name: 'Van 1' })
    await waitFor(() => expect(within(van1).getAllByRole('listitem').at(-1)).toHaveAccessibleName('Swiss Park L 622 · Priscila'))
    const card = within(van1).getAllByRole('listitem').at(-1)!
    expect(within(card).queryByRole('button', { name: /Descer/ })).toBeNull()
    await u.click(within(card).getByRole('button', { name: 'Mais' }))
    await u.click(within(card).getByRole('button', { name: 'Reativar' }))
    await waitFor(() => expect(m.mudarSituacao).toHaveBeenCalledWith('a1', 'agendado'))
  })

  it('inclui um atendimento avulso com os pets do cliente e a janela', async () => {
    const u = userEvent.setup()
    m.listarClientesAtivos.mockResolvedValue([
      { id: 'c9', nome: 'Teresa', torre: null, apto: '51', bairro: null, condominio: { nome: 'Ed. Monet', bairro: 'Jardim' } },
    ])
    m.listarServicosAtivos.mockResolvedValue([{ id: 'banho', nome: 'Banho' }, { id: 'hid', nome: 'Hidratação' }])
    m.listarPetsCliente.mockResolvedValue([{ id: 'toby', nome: 'Toby', porte: 'P' }])
    m.criarAvulso.mockResolvedValue('novo')
    abrir()
    await u.click(await screen.findByRole('button', { name: '+ Atendimento avulso' }))
    const form = screen.getByRole('form', { name: 'Atendimento avulso' })
    await u.type(within(form).getByRole('combobox', { name: 'Cliente' }), 'monet')
    await u.click(await within(form).findByRole('option', { name: /Teresa/ }))
    await waitFor(() => expect(within(form).getByRole('combobox', { name: 'Pet 1' })).toHaveValue('Toby (P)'))
    expect(within(form).getByRole('combobox', { name: 'Serviço 1' })).toHaveValue('Banho')
    await u.click(within(form).getByRole('combobox', { name: 'Janela: das (opcional)' }))
    await u.click(within(form).getByRole('option', { name: '9h' }))
    await u.click(within(form).getByRole('button', { name: 'Incluir no dia' }))
    expect(within(form).getByRole('alert')).toHaveTextContent('início e o fim')
    await u.click(within(form).getByRole('combobox', { name: 'até' }))
    await u.click(within(form).getByRole('option', { name: '10h' }))
    await u.click(within(form).getByRole('button', { name: 'Incluir no dia' }))
    await waitFor(() =>
      expect(m.criarAvulso).toHaveBeenCalledWith({
        data: DATA, van_id: 'v1', cliente_id: 'c9', janela_inicio: '09:00', janela_fim: '10:00',
        itens: [{ pet_id: 'toby', servico_id: 'banho' }],
      }),
    )
  })

  it('trocar a pessoa de banho e tosa grava a escala da van', async () => {
    const u = userEvent.setup()
    abrir()
    const van1 = await screen.findByRole('region', { name: 'Van 1' })
    await u.click(within(van1).getByRole('combobox', { name: 'Banho e tosa' }))
    await u.click(within(van1).getByRole('option', { name: /Angélica/ }))
    await waitFor(() => expect(m.salvarEscala).toHaveBeenCalledWith(DATA, 'v1', 'banho', 'p4', expect.any(Array), expect.any(Array)))
  })
})
