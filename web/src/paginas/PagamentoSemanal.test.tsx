import { act, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import * as dados from '../dados/semana'
import { motivoNaoPagar, segundaDe, somarLinha, totalSemana, type LinhaSemana, type ResumoSemana } from '../lib/semana'
import PagamentoSemanal from './PagamentoSemanal'

vi.mock('../dados/semana')
const d = vi.mocked(dados)

function linha(p: Partial<LinhaSemana>): LinhaSemana {
  return {
    prestador_id: 'x', nome: 'X', funcao: 'banhista', forma_pagamento: 'diaria', diarias: 0, valor_diarias: 0,
    minutos: 0, valor_horas: 0, comissoes: 0, vales: 0, base: 0, extra: 0, motivo_extra: null, ajuste: 0,
    motivo_ajuste: null, ajuste_auto: 0, ajuste_semanas: [], total: 0, pago_em: null, congelado: false, sem_valor: false,
    ponto_pendente: false, van_avisou_diferenca: false, trabalhando_hoje: false, dias: [], ...p,
  }
}

const angelica = linha({
  prestador_id: 'a', nome: 'Angélica', diarias: 3, valor_diarias: 450, comissoes: 40, vales: 50, base: 440,
  extra: 20, motivo_extra: 'ficou até mais tarde', ajuste_auto: 10, ajuste_semanas: [{ semana: '2026-11-23', valor: 10 }],
  total: 470, van_avisou_diferenca: true,
  dias: [
    { data: '2026-11-30', diaria: 150, minutos: 0, valor_horas: 0, ponto_pendente: false, comissoes: 40, vales: 0, sem_valor: false, van_avisou_diferenca: true },
    { data: '2026-12-01', diaria: 150, minutos: 0, valor_horas: 0, ponto_pendente: false, comissoes: 0, vales: 50, sem_valor: false, van_avisou_diferenca: false },
    { data: '2026-12-02', diaria: 150, minutos: 0, valor_horas: 0, ponto_pendente: false, comissoes: 0, vales: 0, sem_valor: false, van_avisou_diferenca: false },
  ],
})
const jose = linha({
  prestador_id: 'j', nome: 'José Bispo', funcao: 'tosador', forma_pagamento: 'hora', minutos: 480, valor_horas: 155.04,
  base: 155.04, total: 155.04, ponto_pendente: true,
  dias: [
    { data: '2026-11-30', diaria: 0, minutos: 480, valor_horas: 155.04, ponto_pendente: false, comissoes: 0, vales: 0, sem_valor: false, van_avisou_diferenca: false },
    { data: '2026-12-01', diaria: 0, minutos: 0, valor_horas: 0, ponto_pendente: true, comissoes: 0, vales: 0, sem_valor: false, van_avisou_diferenca: false },
  ],
})
const leonardo = linha({
  prestador_id: 'l', nome: 'Leonardo', funcao: 'motorista', diarias: 1, valor_diarias: 140, base: 140, total: 140,
  congelado: true, pago_em: '2026-12-03T13:20:00Z',
  dias: [{ data: '2026-11-30', diaria: 140, minutos: 0, valor_horas: 0, ponto_pendente: false, comissoes: 0, vales: 0, sem_valor: false, van_avisou_diferenca: false }],
})

const resumo = (pessoas: LinhaSemana[]): ResumoSemana => ({
  semana: '2026-11-30', de: '2026-11-29', ate: '2026-12-05', comissoes_pendentes: 2, pessoas,
})

function abrir() {
  return render(<MemoryRouter><PagamentoSemanal /></MemoryRouter>)
}

// quinta, 03/12/2026, meio-dia em Brasília: semana de domingo 29/11 a sábado 05/12 (segunda 30/11)
beforeEach(() => {
  vi.resetAllMocks()
  vi.useFakeTimers({ toFake: ['Date', 'setInterval', 'clearInterval'], now: new Date('2026-12-03T15:00:00Z') })
  d.carregarSemana.mockResolvedValue({ resumo: resumo([angelica, jose, leonardo]), pagoPor: { l: 'Carlos' } })
  d.marcarPago.mockResolvedValue()
  d.definirExtra.mockResolvedValue()
  d.desmarcarPago.mockResolvedValue()
  d.marcarTodosPagos.mockResolvedValue({ pagos: 1, pulados: [{ nome: 'José Bispo', motivo: 'tem dia de ponto pendente: corrija o ponto antes de pagar' }] })
})
afterEach(() => { vi.useRealTimers() })

describe('contas do pagamento semanal (T59)', () => {
  it('segunda da semana: domingo conta na seguinte', () => {
    expect(segundaDe('2026-12-03')).toBe('2026-11-30')
    expect(segundaDe('2026-11-30')).toBe('2026-11-30')
    expect(segundaDe('2026-12-05')).toBe('2026-11-30')
    expect(segundaDe('2026-11-29')).toBe('2026-11-30')
    expect(segundaDe('2026-12-06')).toBe('2026-12-07')
  })

  it('a soma das partes bate com o total do banco', () => {
    for (const l of [angelica, jose, leonardo]) expect(somarLinha(l)).toBe(l.total)
    expect(totalSemana([angelica, jose, leonardo])).toBe(765.04)
  })

  it('mesmos motivos de não pagar do banco', () => {
    expect(motivoNaoPagar(angelica)).toBeNull()
    expect(motivoNaoPagar(jose)).toMatch(/ponto pendente/)
    expect(motivoNaoPagar(linha({ total: -10, dias: angelica.dias }))).toMatch(/negativo/)
    expect(motivoNaoPagar(linha({ sem_valor: true }))).toMatch(/valor/)
    expect(motivoNaoPagar(linha({ trabalhando_hoje: true }))).toMatch(/trabalhando/)
    expect(motivoNaoPagar(linha({}))).toBe('nada a pagar nesta semana')
    expect(motivoNaoPagar(leonardo)).toBeNull()
  })
})

describe('tela Pagamento semanal (T59)', () => {
  it('pede a semana em andamento e mostra os totais do resumo_semana', async () => {
    abrir()
    expect(await screen.findByLabelText('Total da semana')).toHaveTextContent('R$ 765,04')
    expect(d.carregarSemana).toHaveBeenCalledWith('2026-11-30')
    expect(screen.getByText(/dom 29\/11 a sáb 05\/12/)).toBeInTheDocument()
    const a = within(screen.getByRole('listitem', { name: 'Angélica' }))
    expect(a.getByLabelText('Total de Angélica')).toHaveTextContent('R$ 470,00')
    expect(a.getByText('3 diárias R$ 450,00 · comissões R$ 40,00 · extra R$ 20,00 · vales − R$ 50,00')).toBeInTheDocument()
    expect(a.getByText('Extra: ficou até mais tarde')).toBeInTheDocument()
    expect(a.getByText('Correção da semana paga de 22/11: + R$ 10,00')).toBeInTheDocument()
    expect(a.getByText('Van avisou diferença na escala')).toBeInTheDocument()
    expect(screen.getByText(/2 comissões pendentes/)).toBeInTheDocument()
  })

  it('detalhe dia a dia', async () => {
    const u = userEvent.setup()
    abrir()
    const a = within(await screen.findByRole('listitem', { name: 'Angélica' }))
    await u.click(a.getByRole('button', { name: 'Dia a dia' }))
    const dias = within(a.getByRole('list', { name: 'Dias de Angélica' }))
    expect(dias.getByText(/diária R\$ 150,00 · comissões R\$ 40,00 · van avisou diferença/)).toBeInTheDocument()
    expect(dias.getByText(/vale − R\$ 50,00/)).toBeInTheDocument()
  })

  it('ponto pendente: não paga e leva para a tela do ponto da semana', async () => {
    abrir()
    const j = within(await screen.findByRole('listitem', { name: 'José Bispo' }))
    expect(j.getByRole('button', { name: 'Marcar José Bispo como pago' })).toBeDisabled()
    expect(j.getByText(/Ainda não dá para pagar: tem dia de ponto pendente/)).toBeInTheDocument()
    expect(j.getByRole('link', { name: 'Ponto pendente: corrigir' })).toHaveAttribute('href', '/admin/ponto?dia=2026-11-29')
  })

  it('tique Pago manda o total mostrado; pago trava a linha', async () => {
    const u = userEvent.setup()
    abrir()
    const a = within(await screen.findByRole('listitem', { name: 'Angélica' }))
    await u.click(a.getByRole('button', { name: 'Marcar Angélica como pago' }))
    expect(d.marcarPago).toHaveBeenCalledWith('a', '2026-11-30', 470)
    await waitFor(() => expect(d.carregarSemana).toHaveBeenCalledTimes(2))

    const l = within(screen.getByRole('listitem', { name: 'Leonardo' }))
    expect(l.getByText(/✓ Pago em 03\/12 às 10:20 por Carlos/)).toBeInTheDocument()
    expect(l.queryByRole('button', { name: /como pago/ })).not.toBeInTheDocument()
    expect(l.queryByRole('button', { name: /Extra/ })).not.toBeInTheDocument()
  })

  it('valor mudou: mostra o recado do banco', async () => {
    d.marcarPago.mockRejectedValueOnce(new Error('O valor mudou (agora R$ 480,00): confira antes de marcar como pago'))
    const u = userEvent.setup()
    abrir()
    const a = within(await screen.findByRole('listitem', { name: 'Angélica' }))
    await u.click(a.getByRole('button', { name: 'Marcar Angélica como pago' }))
    expect(await a.findByRole('alert')).toHaveTextContent('O valor mudou')
  })

  it('extra pede motivo', async () => {
    const u = userEvent.setup()
    abrir()
    const j = within(await screen.findByRole('listitem', { name: 'José Bispo' }))
    await u.click(j.getByRole('button', { name: '+ Extra' }))
    const f = within(j.getByRole('group', { name: 'Extra de José Bispo' }))
    await u.type(f.getByLabelText('Valor do extra'), '30')
    await u.click(f.getByRole('button', { name: 'Salvar extra' }))
    expect(f.getByRole('alert')).toHaveTextContent('Diga o motivo do extra.')
    expect(d.definirExtra).not.toHaveBeenCalled()
    await u.type(f.getByLabelText('Motivo'), 'feriado')
    await u.click(f.getByRole('button', { name: 'Salvar extra' }))
    expect(d.definirExtra).toHaveBeenCalledWith('j', '2026-11-30', 30, 'feriado')
  })

  it('desmarcar pago pede motivo', async () => {
    const u = userEvent.setup()
    abrir()
    const l = within(await screen.findByRole('listitem', { name: 'Leonardo' }))
    await u.click(l.getByRole('button', { name: 'Desmarcar' }))
    const f = within(l.getByRole('group', { name: 'Desmarcar pago de Leonardo' }))
    await u.click(f.getByRole('button', { name: 'Desmarcar pago' }))
    expect(f.getByRole('alert')).toHaveTextContent('Diga o motivo.')
    await u.type(f.getByLabelText('Motivo para desmarcar'), 'pago errado')
    await u.click(f.getByRole('button', { name: 'Desmarcar pago' }))
    expect(d.desmarcarPago).toHaveBeenCalledWith('l', '2026-11-30', 'pago errado')
  })

  it('marcar todos: confirma e mostra quem ficou de fora e por quê', async () => {
    const u = userEvent.setup()
    abrir()
    await u.click(await screen.findByRole('button', { name: 'Marcar todos como pagos' }))
    const c = within(screen.getByRole('group', { name: 'Confirmar pagar todos' }))
    expect(screen.getByRole('group', { name: 'Confirmar pagar todos' })).toHaveTextContent(/Marcar 1 pessoa como paga \(R\$ 470,00\)/)
    await u.click(c.getByRole('button', { name: 'Confirmar' }))
    expect(d.marcarTodosPagos).toHaveBeenCalledWith('2026-11-30')
    const s = await screen.findByRole('status')
    expect(s).toHaveTextContent('1 pessoa marcada como paga.')
    expect(s).toHaveTextContent('José Bispo ficou de fora: tem dia de ponto pendente')
  })

  it('semana anterior; não vai para semana futura', async () => {
    const u = userEvent.setup()
    abrir()
    await screen.findByLabelText('Total da semana')
    expect(screen.getByRole('button', { name: 'Semana seguinte' })).toBeDisabled()
    await u.click(screen.getByRole('button', { name: 'Semana anterior' }))
    expect(d.carregarSemana).toHaveBeenLastCalledWith('2026-11-23')
  })

  it('semana em andamento se atualiza sozinha', async () => {
    abrir()
    await screen.findByLabelText('Total da semana')
    expect(d.carregarSemana).toHaveBeenCalledTimes(1)
    await act(async () => { vi.advanceTimersByTime(60_000) })
    expect(d.carregarSemana).toHaveBeenCalledTimes(2)
  })
})
