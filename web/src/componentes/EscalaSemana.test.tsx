import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import * as cadastros from '../dados/cadastros'
import * as escala from '../dados/escalaSemana'
import * as plan from '../dados/planejamento'
import * as prest from '../dados/prestadores'
import type { DadosEscalaSemana } from '../lib/escalaSemana'
import EscalaSemana from './EscalaSemana'

vi.mock('../dados/escalaSemana')
vi.mock('../dados/cadastros')
vi.mock('../dados/planejamento')
vi.mock('../dados/prestadores')
const m = vi.mocked(escala)

const p = (id: string, funcao: string, dias: number[]) => ({
  id, nome: id, ativo: true, funcao, funcoes: null, sem_custo: false, forma_pagamento: 'diaria', dias_costume: dias, valores: [{ valor: 100, vigencia_inicio: '2026-01-01' }],
})
const dados = (segunda: string) => ({
  segunda, vans: [{ id: 'v1', nome: 'Van 1' }],
  pessoas: [p('Mot', 'motorista', [1, 2, 3, 4, 5, 6]), p('Bia', 'banhista', [3]), p('Ana', 'banhista', [])],
  escala: segunda === '2026-12-14' ? [{ data: '2026-12-16', van_id: 'v1', prestador_id: 'Mot', funcao: 'motorista' }] : [],
  disponibilidade: segunda === '2026-12-14' ? [{ data: '2026-12-17', prestador_id: 'Bia', vem: false, comentario: 'médico' }] : [],
  feriados: [], diasTrabalho: null,
}) as unknown as DadosEscalaSemana
const abrir = (financeiro = true, onMudou = vi.fn()) => {
  render(<MemoryRouter><EscalaSemana hoje="2026-12-16" financeiro={financeiro} onMudou={onMudou} /></MemoryRouter>)
  return onMudou
}

describe('Escala da semana (U121)', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    m.carregarEscalaSemana.mockImplementation(async (s) => dados(s))
    vi.mocked(plan.puxarEscala).mockResolvedValue(0)
  })

  it('lugar vazio: abre a lista com quem vem hoje primeiro e grava na escala', async () => {
    const mudou = abrir()
    await userEvent.click(await screen.findByRole('button', { name: 'Van 1, Qua 16: falta banhista' }))
    const janela = within(screen.getByRole('dialog'))
    expect(janela.getAllByRole('listitem').map((l) => l.textContent)).toEqual(['Bia · vem hoje', 'Ana · banhista'])
    await userEvent.type(janela.getByLabelText('Buscar pelo nome'), 'an')
    await userEvent.click(janela.getByRole('button', { name: /^Ana/ }))
    expect(plan.salvarEscala).toHaveBeenCalledWith('2026-12-16', 'v1', 'banho', 'Ana')
    await waitFor(() => expect(mudou).toHaveBeenCalled())
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })
  it('tocar no nome: Não vem com motivo; Pôr na van para quem está livre', async () => {
    abrir()
    const linhaVan = (await screen.findByRole('rowheader', { name: 'Van 1' })).closest('tr')!
    await userEvent.click(within(linhaVan).getByRole('button', { name: /^Mot/ }))
    await userEvent.click(screen.getByRole('button', { name: 'Não vem' }))
    await userEvent.type(screen.getByLabelText('Motivo (opcional)'), 'folga')
    await userEvent.click(screen.getByRole('button', { name: 'Não vem' }))
    expect(m.marcarNaoVem).toHaveBeenCalledWith('Mot', '2026-12-16', 'folga')
    await userEvent.click(await screen.findByRole('button', { name: /^Bia ?banhista/ }))
    await userEvent.click(screen.getByRole('button', { name: 'Pôr na Van 1' }))
    expect(m.moverEscala).toHaveBeenCalledWith('Bia', 'banho', { data: '2026-12-16', vanId: 'v1' }, undefined)
  })
  it('tocar em quem não vem desfaz; erro do banco aparece', async () => {
    vi.mocked(prest.gravarDisponibilidade).mockRejectedValueOnce(new Error('Sem internet'))
    abrir()
    await userEvent.click(await screen.findByRole('button', { name: /Bia não vem em Qui 17 \(médico\)/ }))
    expect(prest.gravarDisponibilidade).toHaveBeenCalledWith('Bia', '2026-12-17', null, null)
    expect(await screen.findByRole('alert')).toHaveTextContent('Sem internet')
  })
  it('ao abrir, puxa os dias de costume e recarrega se entrou alguém (Thábata 23/12)', async () => {
    vi.mocked(plan.puxarEscala).mockResolvedValue(2)
    abrir()
    await waitFor(() => expect(m.carregarEscalaSemana).toHaveBeenCalledTimes(2))
    expect(plan.puxarEscala).toHaveBeenCalledTimes(1)
  })
  it('feriado: Sim ou Não na própria escala; com Não, o dia vira folga (Thábata 23/12)', async () => {
    const natal = (trabalha: boolean | null) => async (s: string) => ({ ...dados(s), feriados: [{ id: 'f', data: '2026-12-18', nome: 'Natal', abrangencia: 'nacional', cidade: null, trabalha }] }) as unknown as DadosEscalaSemana
    m.carregarEscalaSemana.mockImplementation(natal(null))
    abrir()
    const pergunta = within(await screen.findByRole('group', { name: 'Vai trabalhar? Natal, Sex 18' }))
    m.carregarEscalaSemana.mockImplementation(natal(false))
    await userEvent.click(pergunta.getByRole('button', { name: 'Não' }))
    expect(cadastros.definirTrabalhaFeriado).toHaveBeenCalledWith('2026-12-18', false)
    await waitFor(() => expect(screen.queryByRole('button', { name: /Sex 18: falta/ })).not.toBeInTheDocument())
    expect(screen.getByRole('button', { name: 'Não', pressed: true })).toBeInTheDocument()
  })
  it('dia que passou só mostra; copiar vale para a semana aberta', async () => {
    m.copiarSemanaPassada.mockResolvedValue(4)
    abrir()
    await screen.findByRole('table')
    expect(screen.queryByRole('button', { name: /Seg 14: falta/ })).not.toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Próxima semana' }))
    await screen.findByRole('button', { name: 'Van 1, Seg 21: falta motorista' })
    await userEvent.click(screen.getByRole('button', { name: 'Copiar a semana passada' }))
    expect(m.copiarSemanaPassada).toHaveBeenCalledWith('2026-12-21')
    expect(await screen.findByText('4 nomes copiados da semana passada.')).toBeInTheDocument()
  })
  it('previsto por pessoa só com o módulo financeiro', async () => {
    abrir()
    expect(await screen.findByRole('list', { name: 'Previsto por pessoa' })).toHaveTextContent(/Mot1 diária/)
  })
  it('sem financeiro não mostra valor', async () => {
    abrir(false)
    await screen.findByRole('table')
    expect(screen.queryByText(/Previsto na semana/)).not.toBeInTheDocument()
  })
})
