import { render, screen, within } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import * as dados from '../dados/van'
import type { AtendimentoVan, ListaDia } from '../lib/van'
import VanDia from './VanDia'

vi.mock('../dados/van')
vi.mock('../auth/sessao', () => ({ useSessao: () => ({ usuario: { id: 'u1', nome: 'VAN 01', perfil: 'van', van_id: 'v1' } }) }))
const d = vi.mocked(dados)

const cond = { id: 'k1', nome: 'Res. Atlântico', rua: 'Rua das Figueiras', numero: '88', bairro: 'Centro', cidade: 'Santo André' }
function at(id: string, ordem: number, nome: string, extra: Partial<AtendimentoVan> = {}): AtendimentoVan {
  return {
    id, ordem, situacao: 'agendado', janela_inicio: null, janela_fim: null, hora_no_local: null, hora_iniciado: null,
    hora_finalizado: null, hora_entregue: null,
    cliente: { id: `c${id}`, nome, torre: '2', apto: '31', rua: null, numero: null, bairro: null, cidade: null,
      restricao_horario: null, recado_equipe: null, condominio: cond },
    itens: [], ...extra,
  }
}

function lista(extra: Partial<ListaDia> = {}): ListaDia {
  const a1 = at('1', 1, 'Bruno', { janela_inicio: '09:00:00', janela_fim: '11:00:00' })
  a1.cliente.restricao_horario = 'pronto até 11h'
  a1.cliente.recado_equipe = 'Tocar no interfone 88'
  a1.itens = [
    { id: 'i1', pet_id: 'p1', feito: null, g: false, origem: 'agendado', servico: { nome: 'Banho' },
      pet: { nome: 'Luna', observacoes: 'Tem medo do secador', raca: { nome: 'Vira-lata' } } },
    { id: 'i2', pet_id: 'p1', feito: null, g: false, origem: 'agendado', servico: { nome: 'Tosa da raça' },
      pet: { nome: 'Luna', observacoes: 'Tem medo do secador', raca: { nome: 'Vira-lata' } } },
  ]
  const a2 = at('2', 2, 'Teresa', { situacao: 'cancelado' })
  const a3 = at('3', 3, 'Márcia', { situacao: 'finalizado', hora_finalizado: '2026-12-03T13:40:00Z' })
  a3.cliente = { ...a3.cliente, condominio: null, rua: 'Rua B', numero: '5', bairro: 'Vila', cidade: 'Santo André' }
  return {
    data: '2026-12-03', vanId: 'v1', atendimentos: [a1, a2, a3],
    contatos: [
      { cliente_id: 'c1', nome: 'Portaria', quem_e: 'portaria', principal: false },
      { cliente_id: 'c1', nome: 'Bruno', quem_e: 'dono', principal: true },
    ],
    guardadaEm: '2026-12-03T10:15:00Z', semSinal: false, ...extra,
  }
}

beforeEach(() => {
  vi.resetAllMocks()
  d.assinarDiaVan.mockReturnValue(() => {})
})

describe('App da van · lista do dia', () => {
  it('mostra a lista em ordem com parada, endereço no mapa, janela, recado, leva e busca e pets', async () => {
    d.carregarDiaVan.mockResolvedValue(lista())
    render(<VanDia />)
    const c = within(await screen.findByRole('article', { name: 'Atendimento de Bruno' }))
    expect(d.carregarDiaVan).toHaveBeenCalledWith('v1', expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/))
    expect(c.getByText('Parada 1')).toBeInTheDocument()
    expect(c.getByRole('heading', { name: 'Res. Atlântico · Bruno' })).toBeInTheDocument()
    expect(c.getByText('Torre 2 · Apto 31')).toBeInTheDocument()
    expect(c.getByText('Rua das Figueiras, 88 · Centro · Santo André')).toBeInTheDocument()
    expect(c.getByRole('link', { name: 'Waze' })).toHaveAttribute('href', expect.stringContaining('waze.com'))
    expect(c.getByRole('link', { name: 'Maps' })).toHaveAttribute('href', expect.stringContaining('google.com/maps'))
    expect(c.getByText(/09:00 às 11:00 · pronto até 11h/)).toBeInTheDocument()
    expect(c.getByText(/Tocar no interfone 88/)).toBeInTheDocument()
    expect(c.getByText(/Bruno · dono\(a\); Portaria · portaria/)).toBeInTheDocument()
    expect(c.getByText('Luna · Vira-lata')).toBeInTheDocument()
    expect(c.getByText('Fazer: banho, tosa da raça')).toBeInTheDocument()
    expect(c.getByText('Tem medo do secador')).toBeInTheDocument()
    expect(screen.getByText(/1 de 2 finalizados/)).toBeInTheDocument()
    // ordem da lista
    expect(screen.getAllByRole('article').map((e) => e.getAttribute('aria-label')))
      .toEqual(['Atendimento de Bruno', 'Atendimento de Teresa', 'Atendimento de Márcia'])
  })

  it('cancelado aparece riscado, sem endereço nem serviços', async () => {
    d.carregarDiaVan.mockResolvedValue(lista())
    render(<VanDia />)
    const c = within(await screen.findByRole('article', { name: 'Atendimento de Teresa' }))
    expect(c.getByText('Cancelado')).toBeInTheDocument()
    expect(c.getByRole('heading').parentElement).toHaveClass('line-through')
    expect(c.queryByRole('link')).not.toBeInTheDocument()
    expect(c.queryByText('Parada', { exact: false })).not.toBeInTheDocument()
  })

  it('sem sinal: mostra a lista guardada e avisa', async () => {
    d.carregarDiaVan.mockResolvedValue(lista({ semSinal: true }))
    render(<VanDia />)
    expect(await screen.findByRole('status')).toHaveTextContent('Sem sinal · mostrando a lista guardada às 07:15')
    expect(screen.getByRole('article', { name: 'Atendimento de Bruno' })).toBeInTheDocument()
  })

  it('sem sinal e sem lista guardada: mensagem em português', async () => {
    d.carregarDiaVan.mockRejectedValue(new Error('Sem conexão com a internet. Tente de novo.'))
    render(<VanDia />)
    expect(await screen.findByRole('alert')).toHaveTextContent('Sem conexão com a internet')
  })

  it('nenhum valor em dinheiro nem telefone na tela', async () => {
    d.carregarDiaVan.mockResolvedValue(lista())
    const { container } = render(<VanDia />)
    await screen.findByRole('article', { name: 'Atendimento de Bruno' })
    expect(container.textContent).not.toMatch(/R\$|\+55|\(\d{2}\)\s?\d{4,5}/)
  })

  it('tempo real: assina a lista da própria van', async () => {
    d.carregarDiaVan.mockResolvedValue(lista())
    render(<VanDia />)
    await screen.findByRole('article', { name: 'Atendimento de Bruno' })
    expect(d.assinarDiaVan).toHaveBeenCalledWith('v1', expect.any(String), expect.any(Function))
  })
})
