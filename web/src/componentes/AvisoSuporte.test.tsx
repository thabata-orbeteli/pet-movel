import { act, fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import * as dados from '../dados/painel'
import * as som from '../lib/somAviso'
import * as planejamento from '../dados/planejamento'
import { avisoMostraFaixa, avisoTocaSom } from '../lib/sino'
import { limparSuporte, marcarSuporteVisto, type Novidade } from '../lib/suporte'
import { EVENTO_NOVIDADE } from '../lib/useAtualizar'
import AvisoSuporte, { CONFERIR_MS, REPETIR_SOM_MS } from './AvisoSuporte'

vi.mock('../dados/painel')
vi.mock('../lib/somAviso')
vi.mock('../dados/planejamento')
const d = vi.mocked(dados)
const s = vi.mocked(som)

describe('Aviso de suporte em qualquer tela (Thábata 19/12, item 9)', () => {
  let chegar: (n: Novidade) => void = () => {}
  beforeEach(() => {
    limparSuporte()
    vi.clearAllMocks()
    d.assinarSuporte.mockImplementation((_hoje, cb) => { chegar = cb; return () => {} })
    d.listarSuporteHoje.mockResolvedValue({ lista: [], avisos: [], minutos: 10 })
    s.destravarNoPrimeiroToque.mockReturnValue(() => {})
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
    expect(screen.getByRole('alert', { name: 'Avisos da van' })).toHaveTextContent('portão fechado')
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
    act(() => chegar({ chave: 'alerta-1', texto: 'Van 1 · Ana: Chamar o cliente.', tipo: 'avisar_carlos', atendimentoId: '1' }))
    act(() => chegar({ chave: 'aviso-z', texto: 'Van 2 pediu zona azul', tipo: 'zona_azul', atendimentoId: '2' }))
    expect(screen.getByRole('alert')).toHaveTextContent('Chegaram 2 avisos')
    act(() => marcarSuporteVisto('1'))
    expect(screen.getByRole('alert')).toHaveTextContent('A van está chamando')
    expect(screen.getByRole('alert')).toHaveTextContent('zona azul')
  })

  it('o que pode esperar (conta a vencer) não toca nem mostra faixa', () => {
    render(<MemoryRouter><AvisoSuporte /></MemoryRouter>)
    act(() => chegar({ chave: 'aviso-2', texto: 'Luz vence amanhã', tipo: 'conta_vence' }))
    expect(screen.queryByRole('alert')).toBeNull()
    expect(s.tocarAviso).not.toHaveBeenCalled()
  })

  it('observação só pisca, sem som; "Visto" tira', () => {
    render(<MemoryRouter><AvisoSuporte /></MemoryRouter>)
    act(() => chegar({ chave: 'aviso-o', texto: 'Observação · Van 1 · Ana: alergia', tipo: 'observacao_van', atendimentoId: '1' }))
    expect(screen.getByRole('alert')).toHaveTextContent('Chegou recado')
    expect(screen.queryByRole('group', { name: /Responder/ })).toBeNull()
    expect(screen.queryByRole('button', { name: /Ligar o som/ })).toBeNull()
    expect(s.tocarAviso).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: 'Visto' }))
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it('responde com um toque na faixa: fecha só o pedido respondido', async () => {
    vi.mocked(planejamento.responderSuporte).mockResolvedValue()
    render(<MemoryRouter><AvisoSuporte /></MemoryRouter>)
    // chega depois da primeira conferida
    await act(async () => {})
    act(() => chegar({ chave: 'aviso-z', texto: 'Van 1 pede zona azul', tipo: 'zona_azul', atendimentoId: '1' }))
    act(() => chegar({ chave: 'demora-1', texto: 'Van 1 · Ana: chamar o cliente há 12 min.', tipo: 'espera', atendimentoId: '1' }))
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Não atende, toquem na casa/portaria' })) })
    expect(planejamento.responderSuporte).toHaveBeenCalledWith('1', 'Não atende, toquem na casa/portaria', 'chamar_cliente')
    expect(screen.queryByText(/há 12 min/)).toBeNull()
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Ligado' })) })
    expect(planejamento.responderSuporte).toHaveBeenCalledWith('1', 'Ligado', 'zona_azul')
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it('finalizou com zona azul: avisa com som e "Desligado" fecha (Tata 23/12)', async () => {
    vi.mocked(planejamento.responderSuporte).mockResolvedValue()
    render(<MemoryRouter><AvisoSuporte /></MemoryRouter>)
    await act(async () => {})
    act(() => chegar({ chave: 'aviso-d', texto: 'Van 1 finalizou: desative a zona azul · Ana', tipo: 'zona_azul_desligar', atendimentoId: '1' }))
    expect(screen.getByRole('alert')).toHaveTextContent('desative a zona azul · Ana')
    expect(s.tocarAviso).toHaveBeenCalledTimes(1)
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Desligado' })) })
    expect(planejamento.responderSuporte).toHaveBeenCalledWith('1', 'Desligado', 'zona_azul_desligar')
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it('respondido em outro aparelho some daqui na conferida', async () => {
    vi.useFakeTimers()
    render(<MemoryRouter><AvisoSuporte /></MemoryRouter>)
    await act(async () => {})
    act(() => chegar({ chave: 'aviso-z', texto: 'Van 1 pede zona azul', tipo: 'zona_azul', atendimentoId: '1' }))
    expect(screen.getByRole('alert')).toBeInTheDocument()
    await act(async () => { await vi.advanceTimersByTimeAsync(CONFERIR_MS) })
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it('a conferida do minuto avisa de novo quando o "Cliente demorando" passa do tempo (Tata 19/12)', async () => {
    const agora = Date.now()
    const hoje = new Date(agora).toLocaleDateString('en-CA', { timeZone: 'America/Sao_Paulo' })
    const base = {
      data: hoje, situacao: 'agendado' as const, hora_iniciado: null, hora_finalizado: null, hora_entregue: null,
      recado_equipe: null, recado_problema: false, van: 'Van 1',
    }
    d.listarSuporteHoje.mockResolvedValue({ minutos: 10, avisos: [], lista: [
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
    expect(avisoMostraFaixa('observacao_van')).toBe(true)
    expect(avisoTocaSom('observacao_van')).toBe(false)
    expect(avisoMostraFaixa('conta_vence')).toBe(false)
  })
})
