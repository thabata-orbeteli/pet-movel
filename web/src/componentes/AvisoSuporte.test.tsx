import { act, fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import * as dados from '../dados/painel'
import * as som from '../lib/somAviso'
import { avisoTocaSom } from '../lib/sino'
import { limparSuporte, marcarSuporteVisto, type Novidade } from '../lib/suporte'
import AvisoSuporte, { EVENTO_NOVIDADE, REPETIR_SOM_MS } from './AvisoSuporte'

vi.mock('../dados/painel')
vi.mock('../lib/somAviso')
const d = vi.mocked(dados)
const s = vi.mocked(som)

describe('Aviso de suporte em qualquer tela (Thábata 19/12, item 9)', () => {
  let chegar: (n: Novidade) => void = () => {}
  beforeEach(() => {
    limparSuporte()
    vi.clearAllMocks()
    d.assinarSuporte.mockImplementation((_hoje, cb) => { chegar = cb; return () => {} })
    d.listarSuporteHoje.mockResolvedValue({ lista: [], minutos: 10 })
    s.destravarNoPrimeiroToque.mockReturnValue(() => {})
    s.somLiberado.mockReturnValue(true)
    s.tocarAviso.mockReturnValue(true)
  })
  afterEach(() => { vi.useRealTimers() })

  it('"Avisar o Carlos" mostra a faixa, toca o som, repete até o "Visto" e não volta depois', () => {
    vi.useFakeTimers()
    const recarregou = vi.fn()
    window.addEventListener(EVENTO_NOVIDADE, recarregou)
    render(<MemoryRouter><AvisoSuporte /></MemoryRouter>)
    expect(screen.queryByRole('alert')).toBeNull()
    const n = { chave: 'alerta-1-x', texto: 'A van pediu para avisar: portão fechado.', tipo: 'avisar_carlos', atendimentoId: '1' }
    act(() => chegar(n))
    expect(screen.getByRole('alert', { name: 'A van pediu suporte' })).toHaveTextContent('portão fechado')
    expect(s.tocarAviso).toHaveBeenCalledTimes(1)
    expect(recarregou).toHaveBeenCalledTimes(1)
    act(() => { vi.advanceTimersByTime(REPETIR_SOM_MS * 2) })
    expect(s.tocarAviso).toHaveBeenCalledTimes(3)
    fireEvent.click(screen.getByRole('button', { name: 'Visto' }))
    expect(screen.queryByRole('alert')).toBeNull()
    act(() => { vi.advanceTimersByTime(REPETIR_SOM_MS * 3) })
    expect(s.tocarAviso).toHaveBeenCalledTimes(3)
    // o mesmo pedido chegando de novo (conferida do minuto) não toca outra vez
    act(() => chegar(n))
    expect(screen.queryByRole('alert')).toBeNull()
    window.removeEventListener(EVENTO_NOVIDADE, recarregou)
  })

  it('"Visto" no cartão da Agenda tira só o daquele atendimento', () => {
    render(<MemoryRouter><AvisoSuporte /></MemoryRouter>)
    act(() => chegar({ chave: 'alerta-1', texto: 'Van 1 · Ana: a van pediu para avisar (Cliente demorando).', tipo: 'avisar_carlos', atendimentoId: '1' }))
    act(() => chegar({ chave: 'aviso-z', texto: 'Van 2 pediu zona azul', tipo: 'zona_azul', atendimentoId: '2' }))
    expect(screen.getByRole('alert')).toHaveTextContent('Chegaram 2 avisos')
    act(() => marcarSuporteVisto('1'))
    expect(screen.getByRole('alert')).toHaveTextContent('Chegou agora')
    expect(screen.getByRole('alert')).toHaveTextContent('zona azul')
  })

  it('o que pode esperar (conta a vencer) não toca nem mostra faixa', () => {
    render(<MemoryRouter><AvisoSuporte /></MemoryRouter>)
    act(() => chegar({ chave: 'aviso-2', texto: 'Luz vence amanhã', tipo: 'conta_vence' }))
    expect(screen.queryByRole('alert')).toBeNull()
    expect(s.tocarAviso).not.toHaveBeenCalled()
  })

  it('sem clique antes, o navegador bloqueia o som: aparece "Ligar o som"', () => {
    s.somLiberado.mockReturnValue(false)
    s.tocarAviso.mockReturnValue(false)
    render(<MemoryRouter><AvisoSuporte /></MemoryRouter>)
    act(() => chegar({ chave: 'aviso-3', texto: 'Van 2 pediu zona azul', tipo: 'zona_azul' }))
    expect(screen.getByRole('button', { name: /Ligar o som/ })).toBeInTheDocument()
  })

  it('a conferida do minuto avisa de novo quando o "Cliente demorando" passa do tempo (Tata 19/12)', async () => {
    const agora = Date.now()
    const hoje = new Date(agora).toLocaleDateString('en-CA', { timeZone: 'America/Sao_Paulo' })
    const base = {
      data: hoje, situacao: 'agendado' as const, hora_iniciado: null, hora_finalizado: null, hora_entregue: null,
      recado_equipe: null, recado_problema: false, van: 'Van 1',
    }
    d.listarSuporteHoje.mockResolvedValue({ minutos: 10, lista: [
      // esperando há 40 min sem aviso da equipe: não toca
      { ...base, id: '8', van_id: 'v', cliente: 'Ana', hora_no_local: new Date(agora - 40 * 60_000).toISOString(), alerta_em: null, alerta_motivo: null },
      { ...base, id: '9', van_id: 'v2', cliente: 'Maria', hora_no_local: null, alerta_em: new Date(agora - 15 * 60_000).toISOString(), alerta_motivo: 'Cliente demorando' },
    ] })
    render(<MemoryRouter><AvisoSuporte /></MemoryRouter>)
    const alerta = await screen.findByRole('alert')
    expect(alerta).toHaveTextContent('Van 1 · Maria: cliente demorando há 15 min.')
    expect(alerta).not.toHaveTextContent('Ana')
  })

  it('quais avisos tocam', () => {
    // Tata 19/12: som só para o botão Suporte da van
    for (const t of ['avisar_carlos', 'espera', 'zona_azul']) expect(avisoTocaSom(t)).toBe(true)
    for (const t of ['problema', 'pedido_equipe', 'conflito', 'caixa_diferenca', 'recebimento_diferente', 'conta_vence', 'parece_sem_preco', 'comissoes_refeitas', 'multa_vence']) expect(avisoTocaSom(t)).toBe(false)
  })
})
