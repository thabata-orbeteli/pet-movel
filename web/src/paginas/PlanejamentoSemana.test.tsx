import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router'
import { beforeEach, describe, expect, it, onTestFinished, vi } from 'vitest'
import * as dados from '../dados/planejamento'
import { montarSemana, segundaDaSemana, type AtendimentoSemana } from '../lib/visaoSemana'
import PlanejamentoSemana from './PlanejamentoSemana'

vi.mock('../dados/planejamento')
const m = vi.mocked(dados)

const vans = [{ id: 'v1', nome: 'Van 1' }, { id: 'v2', nome: 'Van 2' }]
const at = (id: string, data: string, van: string, pets: string[], situacao: AtendimentoSemana['situacao'] = 'agendado'): AtendimentoSemana => ({
  id, data, van_id: van, situacao, cliente: { cidade: 'Santo André', condominio: null }, itens: pets.map((p) => ({ pet_id: p })),
})

function Dia() {
  const l = useLocation()
  return <p>Planejamento {l.search}</p>
}

beforeEach(() => {
  vi.resetAllMocks()
  m.carregarSemana.mockImplementation(async (segunda) =>
    montarSemana(segunda, vans, [
      at('a1', '2026-12-14', 'v1', ['p1', 'p2']),
      at('a2', '2026-12-14', 'v1', ['p3', 'p3']),
      at('a3', '2026-12-14', 'v1', ['p4'], 'cancelado'),
      at('a4', '2026-12-15', 'v2', ['p5']),
    ], [{ id: 'f1', data: '2026-12-17', nome: 'Confraternização', abrangencia: 'empresa', cidade: null, meio_expediente: false }]),
  )
})

describe('segundaDaSemana', () => {
  it('quarta e domingo', () => {
    expect(segundaDaSemana('2026-12-16')).toBe('2026-12-14')
    expect(segundaDaSemana('2026-12-14')).toBe('2026-12-14')
    expect(segundaDaSemana('2026-12-13')).toBe('2026-12-14')
  })
})

describe('Visão da semana (U58)', () => {
  it('contagens por van e dia (cancelado não conta), total, feriado e toque abre o dia', async () => {
    // "hoje" fora da semana do teste: o link de hoje vai para /admin sem ?dia
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-01T12:00:00-03:00') })
    onTestFinished(() => { vi.useRealTimers() })
    const u = userEvent.setup()
    render(
      <MemoryRouter initialEntries={['/admin/semana?dia=2026-12-16']}>
        <Routes>
          <Route path="/admin/semana" element={<PlanejamentoSemana />} />
          <Route path="/admin" element={<Dia />} />
        </Routes>
      </MemoryRouter>,
    )
    expect(m.carregarSemana).toHaveBeenCalledWith('2026-12-14')
    const van1 = (await screen.findByRole('rowheader', { name: 'Van 1' })).closest('tr')!
    const celulas = within(van1).getAllByRole('cell')
    expect(celulas).toHaveLength(6)
    expect(celulas[0]).toHaveTextContent('2 clientes · 3 pets')
    expect(celulas[1]).toHaveTextContent('0 clientes · 0 pets')
    const total = screen.getByRole('rowheader', { name: 'Total' }).closest('tr')!
    expect(within(total).getAllByRole('cell')[1]).toHaveTextContent('1 cliente · 1 pet')
    expect(screen.getByText('Sem expediente: Confraternização.')).toBeInTheDocument()
    expect(screen.queryByText(/do ciclo/)).not.toBeInTheDocument()   // U102: sem letras

    await u.click(screen.getByRole('link', { name: /Abrir .*15 de dezembro/ }))
    expect(await screen.findByText('Planejamento ?dia=2026-12-15')).toBeInTheDocument()
  })
})

it('meio expediente cadastrado com a tela aberta aparece ao voltar para o app (Thábata 23/12)', async () => {
  render(<MemoryRouter initialEntries={['/admin/semana?dia=2026-12-24']}><PlanejamentoSemana /></MemoryRouter>)
  await screen.findByRole('rowheader', { name: 'Van 1' })
  m.carregarSemana.mockResolvedValue(montarSemana('2026-12-21', vans, [],
    [{ id: 'f2', data: '2026-12-24', nome: 'Véspera de Natal', abrangencia: 'empresa', cidade: null, meio_expediente: true }]))
  document.dispatchEvent(new Event('visibilitychange'))
  expect(await screen.findByText('Meio expediente: Véspera de Natal.')).toBeInTheDocument()
})

describe('contagem de pets da semana', () => {
  it('pet desmarcado na finalização não conta (Thábata 18/12)', () => {
    const joao: AtendimentoSemana = {
      ...at('j1', '2026-12-14', 'v1', []), situacao: 'finalizado',
      itens: [{ pet_id: 'rex', feito: true }, { pet_id: 'bob', feito: false }, { pet_id: 'mel', feito: false }],
    }
    const s = montarSemana('2026-12-14', vans, [joao, at('a1', '2026-12-14', 'v1', ['p1', 'p2'])], [])
    expect(s.linhas[0].celulas[0]).toMatchObject({ clientes: 2, pets: 3 })
  })
})

describe('nomes dos clientes na semana (Tata 20/12, opção A)', () => {
  it('na ordem, sem cancelado, na cor do card; agenda fixa mudada de dia fica laranja', () => {
    const c = (nome: string) => ({ cidade: 'Santo André', condominio: null, nome })
    const s = montarSemana('2026-12-14', vans, [
      { ...at('x2', '2026-12-14', 'v1', ['p1']), ordem: 2, cliente: c('Bia'), frequencia: 'quinzenal', data_projetada: '2026-12-14' },
      { ...at('x1', '2026-12-14', 'v1', ['p2']), ordem: 1, cliente: c('Ana'), frequencia: 'semanal', data_projetada: '2026-12-15' },
      { ...at('x3', '2026-12-14', 'v1', ['p3']), ordem: 3, cliente: c('Caio'), frequencia: null, origem: 'encaixe', doPedido: true },
      { ...at('x4', '2026-12-14', 'v1', ['p4'], 'cancelado'), ordem: 4, cliente: c('Duda') },
    ], [])
    expect(s.linhas[0].celulas[0].lista.map((x) => [x.nome, x.tipo])).toEqual([
      ['Ana', 'adiantado'], ['Bia', 'quinzenal'], ['Caio', 'pendencia'],
    ])
  })
  it('com o endereço, igual ao card da Agenda (Tata 21/12)', () => {
    const swiss = { id: 's', nome: 'Swiss Park', bairro: 'Centro', cidade: 'São Bernardo do Campo' }
    const s = montarSemana('2026-12-14', vans, [
      { ...at('y1', '2026-12-14', 'v1', ['p1']), ordem: 1, cliente: { cidade: null, condominio: swiss, torre: 'L', apto: '622', nome: 'Ana' } },
      { ...at('y2', '2026-12-14', 'v1', ['p2']), ordem: 2, cliente: { cidade: 'Santo André', condominio: null, bairro: 'Vila Assunção', nome: 'Ana' } },
    ], [])
    expect(s.linhas[0].celulas[0].lista.map((x) => x.nome)).toEqual(['Swiss Park L 622 · Ana', 'Vila Assunção · Ana'])
  })
})
