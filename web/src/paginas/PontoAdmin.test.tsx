import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import * as dados from '../dados/pontoAdmin'
import { montarCorrecao, semanaDe } from '../lib/pontoAdmin'
import { MemoryRouter } from 'react-router'
import PontoAdmin from './PontoAdmin'

vi.mock('../dados/pontoAdmin')
const d = vi.mocked(dados)

// quinta, 03/12/2026, meio-dia em Brasília: semana de domingo 29/11 a sábado 05/12
beforeEach(() => {
  vi.resetAllMocks()
  vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-03T15:00:00Z') })
  d.carregarSemanaPonto.mockResolvedValue({
    pessoas: [{ id: 'p1', nome: 'José Bispo' }],
    dias: {
      p1: [
        { data: '2026-11-30', entrada: '2026-11-30T11:00:00Z', saida_almoco: '2026-11-30T15:00:00Z', volta_almoco: '2026-11-30T16:00:00Z',
          saida: '2026-11-30T20:00:00Z', corrigido_em: null, corrigido_por: null, motivo_correcao: null },
        { data: '2026-12-01', entrada: '2026-12-01T11:00:00Z', saida_almoco: null, volta_almoco: null, saida: null,
          corrigido_em: null, corrigido_por: null, motivo_correcao: null },
        { data: '2026-12-02', entrada: '2026-12-02T11:00:00Z', saida_almoco: '2026-12-02T15:00:00Z', volta_almoco: '2026-12-02T15:00:00Z',
          saida: '2026-12-02T15:00:00Z', corrigido_em: '2026-12-03T13:20:00Z', corrigido_por: 'Carlos', motivo_correcao: 'meio período' },
      ],
    },
    pendentes: [{ prestador_id: 'p1', data: '2026-12-01', motivo: 'sem saída' }],
  })
  d.corrigirPonto.mockResolvedValue()
})
afterEach(() => { vi.useRealTimers() })

describe('Ponto do Carlos (R42)', () => {
  it('semana de domingo a sábado', () => {
    expect(semanaDe('2026-12-03')).toEqual(['2026-11-29', '2026-11-30', '2026-12-01', '2026-12-02', '2026-12-03', '2026-12-04', '2026-12-05'])
    expect(semanaDe('2026-11-29')[0]).toBe('2026-11-29')
  })

  it('mostra as marcações, horas, o dia pendente em destaque e quem corrigiu', async () => {
    render(<MemoryRouter><PontoAdmin /></MemoryRouter>)
    const p = within(await screen.findByRole('region', { name: 'José Bispo' }))
    expect(d.carregarSemanaPonto).toHaveBeenCalledWith('2026-11-29', '2026-12-05')
    expect(p.getByText('seg 30/11 · 8h 00min')).toBeInTheDocument()
    expect(p.getByText('Entrada 08:00 · almoço 12:00–13:00 · saída 17:00')).toBeInTheDocument()
    expect(p.getByText('sem saída')).toBeInTheDocument()
    expect(p.getByText(/ter 01\/12 · pendente/)).toBeInTheDocument()
    expect(p.getByText(/almoço não fez/)).toBeInTheDocument()
    expect(p.getByText(/Corrigido por Carlos em 03\/12.*10:20 · meio período/)).toBeInTheDocument()
    expect(p.getByText('Semana: 12h 00min')).toBeInTheDocument()
  })

  it('corrigir chama corrigir_ponto e recarrega; sem motivo não salva', async () => {
    const u = userEvent.setup()
    render(<MemoryRouter><PontoAdmin /></MemoryRouter>)
    const p = within(await screen.findByRole('region', { name: 'José Bispo' }))
    await u.click(p.getByRole('button', { name: 'Corrigir José Bispo ter 01/12' }))
    const f = within(p.getByRole('group', { name: 'Corrigir José Bispo ter 01/12' }))
    expect(f.getByLabelText('Entrada')).toHaveValue('08:00')
    await u.type(f.getByLabelText('Saída'), '17:00')
    await u.click(f.getByRole('checkbox', { name: /Não fez almoço/ }))
    await u.type(f.getByLabelText('Motivo (opcional)'), 'esqueceu a saída')
    await u.click(f.getByRole('button', { name: 'Salvar correção' }))
    await waitFor(() => expect(d.corrigirPonto).toHaveBeenCalledWith('p1', '2026-12-01', {
      entrada: '2026-12-01T08:00:00-03:00', saida_almoco: '2026-12-01T17:00:00-03:00', volta_almoco: '2026-12-01T17:00:00-03:00',
      saida: '2026-12-01T17:00:00-03:00', motivo: 'esqueceu a saída',
    }))
    await waitFor(() => expect(d.carregarSemanaPonto).toHaveBeenCalledTimes(2))
  })

  it('dia que não veio não tem o que corrigir; escalado sem ponto tem; hoje sim, futuro não (Thábata 23/12)', async () => {
    const base = await d.carregarSemanaPonto('', '')
    d.carregarSemanaPonto.mockResolvedValue({ ...base, dias: { p1: base.dias.p1.filter((x) => x.data !== '2026-12-02') },
      pendentes: [...base.pendentes, { prestador_id: 'p1', data: '2026-12-02', motivo: 'na escala, sem ponto' }] })
    render(<MemoryRouter><PontoAdmin /></MemoryRouter>)
    const p = within(await screen.findByRole('region', { name: 'José Bispo' }))
    expect(p.getByRole('button', { name: 'Corrigir José Bispo qui 03/12' })).toBeInTheDocument()
    expect(p.queryByRole('button', { name: 'Corrigir José Bispo sex 04/12' })).not.toBeInTheDocument()
    expect(p.getByText('dom 29/11 · não trabalhou')).toBeInTheDocument()
    expect(p.queryByRole('button', { name: 'Corrigir José Bispo dom 29/11' })).not.toBeInTheDocument()
    expect(p.getByRole('button', { name: 'Corrigir José Bispo qua 02/12' })).toBeInTheDocument()
  })

  it('meio expediente (Thábata 23/12): sem campos de almoço no Corrigir e sem desconto', async () => {
    const base = await d.carregarSemanaPonto('', '')
    d.carregarSemanaPonto.mockResolvedValue({ ...base, meios: ['2026-11-30'], pendentes: [],
      dias: { p1: [{ ...base.dias.p1[0], entrada: '2026-12-24T11:00:00Z', saida: '2026-12-24T16:00:00Z', data: '2026-11-30', saida_almoco: null, volta_almoco: null, meio: true }] } })
    render(<MemoryRouter><PontoAdmin /></MemoryRouter>)
    const p = within(await screen.findByRole('region', { name: 'José Bispo' }))
    expect(p.getByText(/seg 30\/11 · 5h 00min/)).toHaveTextContent('meio expediente')
    expect(p.getByText('Entrada 08:00 · saída 13:00')).toBeInTheDocument()
    await userEvent.click(p.getByRole('button', { name: 'Corrigir José Bispo seg 30/11' }))
    expect(p.getByLabelText('Entrada')).toBeInTheDocument()
    expect(p.queryByLabelText(/almoço/i)).not.toBeInTheDocument()
  })

  it('"não fez almoço" exige entrada e saída', () => {
    expect(montarCorrecao('2026-12-01', { entrada: '08:00', saida_almoco: '', volta_almoco: '', saida: '', semAlmoco: true, motivo: 'x' }))
      .toEqual({ erro: 'Para "não fez almoço", preencha a entrada e a saída.' })
  })
})
