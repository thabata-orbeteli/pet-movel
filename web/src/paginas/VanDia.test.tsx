import { act, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import * as dados from '../dados/van'
import { Fila, armazemMemoria } from '../lib/fila'
import type { AtendimentoVan, ListaDia } from '../lib/van'
import VanDia from './VanDia'
import fonteVanDia from './VanDia.tsx?raw'
import fonteDadosVan from '../dados/van.ts?raw'

vi.mock('../dados/van')
vi.mock('../lib/caixa', async (original) => ({ ...(await original<typeof import('../lib/caixa')>()), reduzirFoto: async (f: Blob) => f }))
vi.mock('../auth/sessao', () => ({ useSessao: () => ({ usuario: { id: 'u1', nome: 'VAN 01', perfil: 'van', van_id: 'v1', empresa_id: 'e1' } }) }))
const d = vi.mocked(dados)

// fila de verdade, guardando na memória, com o celular sem sinal
let fila: Fila
vi.mock('../lib/fila', async (original) => ({ ...(await original<typeof import('../lib/fila')>()), filaDaVan: () => fila }))
function filaSemSinal() {
  return new Fila({
    armazem: armazemMemoria(),
    enviar: async () => { throw new TypeError('Failed to fetch') },
    renovarSessao: async () => true,
    usuarioAtual: async () => 'u1',
  })
}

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
  fila = filaSemSinal()
})

describe('App da van · lista do dia', () => {
  it('mostra a lista em ordem com parada, endereço no mapa, janela, recado, leva e busca e pets', async () => {
    d.carregarDiaVan.mockResolvedValue(lista())
    render(<MemoryRouter><VanDia /></MemoryRouter>)
    const c = within(await screen.findByRole('article', { name: 'Atendimento de Bruno' }))
    expect(d.carregarDiaVan).toHaveBeenCalledWith('v1', expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/))
    expect(c.getByText('Parada 1')).toBeInTheDocument()
    expect(c.getByRole('heading', { name: 'Res. Atlântico · Bruno' })).toBeInTheDocument()
    expect(c.getByText('Torre 2 · Apto 31')).toBeInTheDocument()
    expect(c.getByText('Rua das Figueiras, 88 · Centro · Santo André')).toBeInTheDocument()
    expect(c.getByRole('link', { name: 'GPS' })).toHaveAttribute('href', expect.stringContaining('google.com/maps'))
    expect(c.queryByRole('link', { name: 'Waze' })).not.toBeInTheDocument()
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
    render(<MemoryRouter><VanDia /></MemoryRouter>)
    const c = within(await screen.findByRole('article', { name: 'Atendimento de Teresa' }))
    expect(c.getByText('Cancelado')).toBeInTheDocument()
    expect(c.getByRole('heading').parentElement).toHaveClass('line-through')
    expect(c.queryByRole('link')).not.toBeInTheDocument()
    expect(c.queryByText('Parada', { exact: false })).not.toBeInTheDocument()
  })

  it('sem sinal: mostra a lista guardada e avisa', async () => {
    d.carregarDiaVan.mockResolvedValue(lista({ semSinal: true }))
    render(<MemoryRouter><VanDia /></MemoryRouter>)
    expect(await screen.findByRole('status')).toHaveTextContent('Sem sinal · mostrando a lista guardada às 07:15')
    expect(screen.getByRole('article', { name: 'Atendimento de Bruno' })).toBeInTheDocument()
  })

  it('sinal fraco (23/12): banco demorando, mostra a guardada depois de 4 s e troca quando a nova chega', async () => {
    vi.useFakeTimers()
    let chegar: (l: ListaDia) => void = () => undefined
    d.carregarDiaVan.mockReturnValue(new Promise((r) => { chegar = r }))
    d.lerDiaGuardado.mockResolvedValue(lista({ semSinal: true }))
    render(<MemoryRouter><VanDia /></MemoryRouter>)
    await act(async () => { await vi.advanceTimersByTimeAsync(3_900) })
    expect(screen.queryByText(/mostrando a lista guardada/)).not.toBeInTheDocument()
    await act(async () => { await vi.advanceTimersByTimeAsync(200) })
    expect(screen.getByText(/mostrando a lista guardada/)).toBeInTheDocument()
    await act(async () => { chegar(lista()); await vi.advanceTimersByTimeAsync(0) })
    expect(screen.queryByText(/mostrando a lista guardada/)).not.toBeInTheDocument()
    expect(screen.getByRole('article', { name: 'Atendimento de Bruno' })).toBeInTheDocument()
    vi.useRealTimers()
  })

  it('sem sinal e sem lista guardada: mensagem em português', async () => {
    d.carregarDiaVan.mockRejectedValue(new Error('Sem conexão com a internet. Tente de novo.'))
    render(<MemoryRouter><VanDia /></MemoryRouter>)
    expect(await screen.findByRole('alert')).toHaveTextContent('Sem conexão com a internet')
  })

  it('nenhum valor em dinheiro nem telefone na tela', async () => {
    d.carregarDiaVan.mockResolvedValue(lista())
    const { container } = render(<MemoryRouter><VanDia /></MemoryRouter>)
    await screen.findByRole('article', { name: 'Atendimento de Bruno' })
    expect(container.textContent).not.toMatch(/R\$|\+55|\(\d{2}\)\s?\d{4,5}/)
  })

  it('tempo real: assina a lista da própria van', async () => {
    d.carregarDiaVan.mockResolvedValue(lista())
    render(<MemoryRouter><VanDia /></MemoryRouter>)
    await screen.findByRole('article', { name: 'Atendimento de Bruno' })
    expect(d.assinarDiaVan).toHaveBeenCalledWith('v1', expect.any(String), expect.any(Function))
  })
})

describe('App da van · toques', () => {
  const enfileiradas = async () => (await fila.listar()).map((a) =>
    a.funcao === 'registrar_evento' ? `${a.args.p_atendimento}:${a.args.p_tipo}` : `${a.args.p_atendimento}:finalizar`)

  it('só Iniciar e Finalizar (Thábata 19/12), cada toque com hora, guardado "a enviar" sem sinal', async () => {
    const u = userEvent.setup()
    d.carregarDiaVan.mockResolvedValue(lista())
    render(<MemoryRouter><VanDia /></MemoryRouter>)
    const c = within(await screen.findByRole('article', { name: 'Atendimento de Márcia' }))
    // Márcia já está finalizada: sem botão (o "Entregue" está escondido)
    expect(c.queryByRole('button', { name: 'Entregue' })).not.toBeInTheDocument()
    expect(c.queryByRole('button', { name: /Iniciar|Finalizar/ })).not.toBeInTheDocument()

    const b = () => within(screen.getByRole('article', { name: 'Atendimento de Bruno' }))
    await screen.findByRole('article', { name: 'Atendimento de Bruno' })
    expect(b().queryByRole('button', { name: 'Cheguei' })).not.toBeInTheDocument()
    expect(b().queryByRole('button', { name: 'No local' })).not.toBeInTheDocument()
    await u.click(b().getByRole('button', { name: 'Iniciar' }))
    await waitFor(() => expect(b().queryByRole('button', { name: 'Iniciar' })).not.toBeInTheDocument())
    expect(b().getByText(/^Iniciado \d{2}:\d{2}$/, { selector: 'span' })).toBeInTheDocument()
    expect(b().getByText('a enviar')).toBeInTheDocument()
    expect(screen.getByRole('status', { name: 'A enviar' })).toHaveTextContent('1 ação a enviar')

    await u.click(b().getByRole('button', { name: 'Finalizar' }))
    const dialogo = within(screen.getByRole('dialog', { name: 'Finalizar Bruno' }))
    await u.click(dialogo.getByRole('button', { name: 'Confirmar Finalizado' }))
    await waitFor(() => expect(b().queryByRole('button', { name: 'Finalizar' })).not.toBeInTheDocument())
    expect(b().queryByRole('button', { name: 'Entregue' })).not.toBeInTheDocument()

    expect(await enfileiradas()).toEqual(['1:iniciado', '1:finalizar'])
    const fin = (await fila.listar()).find((a) => a.funcao === 'finalizar_atendimento')!
    expect(fin.args).toMatchObject({ p_id: fin.id, p_atendimento: '1', p_itens_feitos: ['i1', 'i2'] })
    expect(fin.args.p_hora_celular).toBe(fin.hora)
    expect(screen.getByRole('status', { name: 'A enviar' })).toHaveTextContent('2 ações a enviar')
  })

  it('Finalizar direto, sem Iniciar (Iniciar é opcional)', async () => {
    const u = userEvent.setup()
    d.carregarDiaVan.mockResolvedValue(lista())
    render(<MemoryRouter><VanDia /></MemoryRouter>)
    const b = within(await screen.findByRole('article', { name: 'Atendimento de Bruno' }))
    await u.click(b.getByRole('button', { name: 'Finalizar' }))
    const dialogo = within(screen.getByRole('dialog', { name: 'Finalizar Bruno' }))
    await u.click(dialogo.getByRole('checkbox', { name: 'Luna · Tosa da raça' }))
    await u.click(dialogo.getByRole('button', { name: 'Confirmar Finalizado' }))
    await waitFor(async () => expect(await enfileiradas()).toEqual(['1:finalizar']))
    expect((await fila.listar())[0].args.p_itens_feitos).toEqual(['i1'])
    const depois = within(screen.getByRole('article', { name: 'Atendimento de Bruno' }))
    expect(depois.queryByRole('button', { name: /Iniciar|Finalizar|Entregue/ })).not.toBeInTheDocument()
  })

  it('a janela do Finalizar cobre a tela, por cima da lista, onde quer que o card esteja (Tata 19/12)', async () => {
    const u = userEvent.setup()
    d.carregarDiaVan.mockResolvedValue(lista())
    render(<MemoryRouter><VanDia /></MemoryRouter>)
    const artigo = await screen.findByRole('article', { name: 'Atendimento de Bruno' })
    await u.click(within(artigo).getByRole('button', { name: 'Finalizar' }))
    const dialogo = screen.getByRole('dialog', { name: 'Finalizar Bruno' })
    expect(dialogo).toHaveAttribute('aria-modal', 'true')
    expect(dialogo.parentElement).toHaveClass('fixed', 'inset-0', 'z-50')
  })

  it('parada com 2 clientes: Iniciar vale só para o próprio atendimento', async () => {
    const u = userEvent.setup()
    const l = lista()
    l.atendimentos[1] = { ...l.atendimentos[1], situacao: 'agendado' } // Teresa no mesmo condomínio, logo depois
    d.carregarDiaVan.mockResolvedValue(l)
    render(<MemoryRouter><VanDia /></MemoryRouter>)
    const b = within(await screen.findByRole('article', { name: 'Atendimento de Bruno' }))
    expect(b.getByText('Parada 1')).toBeInTheDocument()
    expect(within(screen.getByRole('article', { name: 'Atendimento de Teresa' })).getByText('Parada 1')).toBeInTheDocument()
    await u.click(b.getByRole('button', { name: 'Iniciar' }))
    await waitFor(async () => expect(await enfileiradas()).toEqual(['1:iniciado']))
    expect(within(screen.getByRole('article', { name: 'Atendimento de Teresa' })).getByRole('button', { name: 'Iniciar' })).toBeInTheDocument()
  })

  it('Ajuda › Chamar o cliente: um toque; fica "a enviar" sem sinal', async () => {
    const u = userEvent.setup()
    d.carregarDiaVan.mockResolvedValue(lista())
    render(<MemoryRouter><VanDia /></MemoryRouter>)
    const b = () => within(screen.getByRole('article', { name: 'Atendimento de Bruno' }))
    await screen.findByRole('article', { name: 'Atendimento de Bruno' })
    await u.click(b().getByRole('button', { name: 'Ajuda' }))
    expect(within(b().getByRole('group', { name: 'Ajuda' })).getAllByRole('button').map((x) => x.textContent))
      .toEqual(['Chamar o cliente', 'Zona azul', 'Observação'])
    await u.click(b().getByRole('button', { name: 'Chamar o cliente' }))
    await waitFor(async () => expect(await enfileiradas()).toEqual(['1:avisar_carlos']))
    expect((await fila.listar())[0].args.p_dados).toEqual({ motivo: 'Chamar o cliente' })
    expect(await b().findByText('Chamar o cliente: aviso a enviar')).toBeInTheDocument()
  })

  it('Ajuda fica sem reação só com este finalizado e o próximo da lista iniciado (Tata 23/12)', async () => {
    const u = userEvent.setup()
    const l = lista()
    l.atendimentos[0] = { ...l.atendimentos[0], situacao: 'finalizado', hora_finalizado: '2026-12-03T13:00:00Z' }
    l.atendimentos[2] = { ...l.atendimentos[2], situacao: 'agendado', hora_finalizado: null }
    d.carregarDiaVan.mockResolvedValue(l)
    render(<MemoryRouter><VanDia /></MemoryRouter>)
    const b = within(await screen.findByRole('article', { name: 'Atendimento de Bruno' }))
    // finalizado, mas o próximo não começou (o cancelado no meio não conta): ainda dá para chamar, sem zona azul
    await u.click(b.getByRole('button', { name: 'Ajuda' }))
    expect(within(b.getByRole('group', { name: 'Ajuda' })).getAllByRole('button').map((x) => x.textContent))
      .toEqual(['Chamar o cliente', 'Observação'])
    // iniciou o próximo, mesmo sem sinal: o botão continua lá, apagado; o GPS continua
    const m = within(screen.getByRole('article', { name: 'Atendimento de Márcia' }))
    await u.click(m.getByRole('button', { name: 'Iniciar' }))
    await waitFor(() => expect(b.getByRole('button', { name: 'Ajuda' })).toBeDisabled())
    expect(b.queryByRole('group', { name: 'Ajuda' })).not.toBeInTheDocument()
    expect(b.getByRole('link', { name: 'GPS' })).toBeInTheDocument()
    expect(m.getByRole('button', { name: 'Ajuda' })).toBeEnabled()
  })

  it('a resposta do Carlos aparece no card e fecha o "foi avisado"', async () => {
    const l = lista()
    l.atendimentos[0] = { ...l.atendimentos[0], alerta_em: '2026-12-03T12:00:00Z', alerta_motivo: 'Chamar o cliente' }
    l.atendimentos[2] = { ...l.atendimentos[2], alerta_em: '2026-12-03T12:00:00Z', alerta_motivo: 'Chamar o cliente',
      alerta_respondido_em: '2026-12-03T12:03:00Z', resposta_suporte: 'Descendo', resposta_suporte_em: '2026-12-03T12:03:00Z' }
    d.carregarDiaVan.mockResolvedValue(l)
    render(<MemoryRouter><VanDia /></MemoryRouter>)
    const b = within(await screen.findByRole('article', { name: 'Atendimento de Bruno' }))
    expect(b.getByText('✓ Chamar o cliente: o Carlos foi avisado às 09:00')).toBeInTheDocument()
    const m = within(screen.getByRole('article', { name: 'Atendimento de Márcia' }))
    expect(m.getByText('O Carlos respondeu às 09:03: Descendo')).toBeInTheDocument()
    expect(m.queryByText(/foi avisado/)).not.toBeInTheDocument()
  })

  it('Ajuda › Observação: texto livre, mais de uma vez, e a foto só pela câmera', async () => {
    const u = userEvent.setup()
    d.carregarDiaVan.mockResolvedValue(lista())
    render(<MemoryRouter><VanDia /></MemoryRouter>)
    const b = within(await screen.findByRole('article', { name: 'Atendimento de Bruno' }))
    const mandar = async (texto: string) => {
      await u.click(b.getByRole('button', { name: 'Ajuda' }))
      await u.click(b.getByRole('button', { name: 'Observação' }))
      expect(b.getByRole('button', { name: 'Enviar' })).toBeDisabled()
      const foto = b.getByLabelText('Foto da observação')
      expect(foto).toHaveAttribute('capture', 'environment')
      expect(foto).not.toHaveAttribute('multiple')
      await u.type(b.getByRole('textbox', { name: 'Observação para o Carlos' }), texto)
      await u.click(b.getByRole('button', { name: 'Enviar' }))
    }
    await mandar('Portaria não deixa subir')
    await mandar('Pet com alergia')
    await waitFor(async () => expect(await fila.listar()).toHaveLength(2))
    const acoes = await fila.listar()
    expect(acoes.map((x) => x.funcao)).toEqual(['enviar_observacao', 'enviar_observacao'])
    expect(acoes[0].args).toEqual({ p_id: acoes[0].id, p_atendimento: '1', p_texto: 'Portaria não deixa subir', p_hora_celular: acoes[0].hora })
    expect(b.getByText('Observação a enviar')).toBeInTheDocument()
  })

  it('a foto vai na fila depois do texto, ligada à observação', async () => {
    const u = userEvent.setup()
    d.carregarDiaVan.mockResolvedValue(lista())
    render(<MemoryRouter><VanDia /></MemoryRouter>)
    const b = within(await screen.findByRole('article', { name: 'Atendimento de Bruno' }))
    await u.click(b.getByRole('button', { name: 'Ajuda' }))
    await u.click(b.getByRole('button', { name: 'Observação' }))
    await u.upload(b.getByLabelText('Foto da observação'), new File(['x'], 'foto.jpg', { type: 'image/jpeg' }))
    expect(b.getByRole('button', { name: 'Tirar foto 1' })).toBeInTheDocument()
    await u.type(b.getByRole('textbox', { name: 'Observação para o Carlos' }), 'Ferida na pata')
    await u.click(b.getByRole('button', { name: 'Enviar' }))
    await waitFor(async () => expect((await fila.listar()).map((x) => x.funcao)).toEqual(['enviar_observacao', 'anexar_foto_atendimento']))
    const [texto, foto] = await fila.listar()
    expect(foto.args).toMatchObject({ p_atendimento: '1', p_observacao: texto.id, _bucket: 'atendimentos' })
  })
})

describe('App da van · pedir zona azul (U13)', () => {
  beforeEach(() => localStorage.clear())

  it('um toque guarda o pedido na fila sem sinal e mostra "a enviar"; não dá para pedir de novo', async () => {
    const u = userEvent.setup()
    d.carregarDiaVan.mockResolvedValue(lista())
    render(<MemoryRouter><VanDia /></MemoryRouter>)
    const b = () => within(screen.getByRole('article', { name: 'Atendimento de Bruno' }))
    await screen.findByRole('article', { name: 'Atendimento de Bruno' })
    await u.click(b().getByRole('button', { name: 'Ajuda' }))
    await u.click(b().getByRole('button', { name: 'Zona azul' }))
    await waitFor(() => expect(b().getByText('Zona azul: pedido a enviar')).toBeInTheDocument())
    await u.click(b().getByRole('button', { name: 'Ajuda' }))
    expect(b().queryByRole('button', { name: 'Zona azul' })).not.toBeInTheDocument()
    const acoes = await fila.listar()
    expect(acoes).toHaveLength(1)
    expect(acoes[0].funcao).toBe('pedir_zona_azul')
    expect(acoes[0].args).toEqual({ p_id: acoes[0].id, p_atendimento: '1', p_hora_celular: acoes[0].hora })
  })

  it('entregue ao banco: "Pedido enviado"; passada meia hora, o botão volta', async () => {
    const u = userEvent.setup()
    const enviar = vi.fn(async () => ({ data: 'aplicado', error: null }))
    fila = new Fila({ armazem: armazemMemoria(), enviar, renovarSessao: async () => true, usuarioAtual: async () => 'u1' })
    d.carregarDiaVan.mockResolvedValue(lista())
    const r = render(<MemoryRouter><VanDia /></MemoryRouter>)
    const b = () => within(screen.getByRole('article', { name: 'Atendimento de Bruno' }))
    await screen.findByRole('article', { name: 'Atendimento de Bruno' })
    await u.click(b().getByRole('button', { name: 'Ajuda' }))
    await u.click(b().getByRole('button', { name: 'Zona azul' }))
    await waitFor(() => expect(b().getByText(/^✓ Zona azul: pedido enviado às \d{2}:\d{2}$/)).toBeInTheDocument())
    expect(enviar).toHaveBeenCalledWith('pedir_zona_azul', expect.objectContaining({ p_atendimento: '1' }))
    r.unmount()

    // pedido de 31 minutos atrás (guardado no celular): pode pedir de novo
    localStorage.setItem('zona-azul-pedidos', JSON.stringify({ 1: Date.now() - 31 * 60_000 }))
    render(<MemoryRouter><VanDia /></MemoryRouter>)
    const b2 = within(await screen.findByRole('article', { name: 'Atendimento de Bruno' }))
    await u.click(b2.getByRole('button', { name: 'Ajuda' }))
    expect(b2.getByRole('button', { name: 'Zona azul' })).toBeInTheDocument()
  })
})

describe('App da van · finalização (T30)', () => {
  const comExtras = (l: ListaDia): ListaDia => ({
    ...l,
    pets: [{ id: 'p1', nome: 'Luna', cliente_id: 'c1' }, { id: 'p9', nome: 'Thor', cliente_id: 'c1' }, { id: 'px', nome: 'Rex', cliente_id: 'c2' }],
    servicos: [{ id: 's1', nome: 'Banho' }, { id: 's3', nome: 'Hidratação' }],
  })

  it('serviço a mais (pet do cliente), G por pet vão na finalização, sem nenhum valor na tela', async () => {
    const u = userEvent.setup()
    d.carregarDiaVan.mockResolvedValue(comExtras(lista()))
    render(<MemoryRouter><VanDia /></MemoryRouter>)
    const b = within(await screen.findByRole('article', { name: 'Atendimento de Bruno' }))
    await u.click(b.getByRole('button', { name: 'Finalizar' }))
    const f = within(screen.getByRole('dialog', { name: 'Finalizar Bruno' }))
    await u.click(f.getByRole('button', { name: '+ Fiz outro serviço' }))
    await u.click(f.getByRole('combobox', { name: 'Pet' }))
    expect(f.queryByRole('option', { name: 'Rex' })).not.toBeInTheDocument() // pet de outro cliente não aparece
    await u.click(f.getByRole('option', { name: 'Thor' }))
    await u.click(f.getByRole('combobox', { name: 'Serviço' }))
    await u.click(f.getByRole('option', { name: 'Hidratação' }))
    await u.click(f.getByRole('button', { name: 'Incluir' }))
    expect(f.getByText('+ Thor · Hidratação')).toBeInTheDocument()
    await u.click(f.getByRole('checkbox', { name: 'Thor · G' }))
    // U119: recado, foto e Problema saíram do Finalizar (vão pelo "Ajuda")
    expect(f.queryByRole('textbox')).not.toBeInTheDocument()
    expect(f.queryByRole('button', { name: /Problema|foto/i })).not.toBeInTheDocument()
    expect(screen.getByRole('dialog').textContent).not.toMatch(/R\$|comiss/i)
    await u.click(f.getByRole('button', { name: 'Confirmar Finalizado' }))
    await waitFor(async () => expect(await fila.listar()).toHaveLength(1))
    expect((await fila.listar())[0].args).toMatchObject({
      p_atendimento: '1', p_itens_feitos: ['i1', 'i2'], p_a_mais: [{ pet_id: 'p9', servico_id: 's3' }],
      p_pets_g: ['p9'],
    })
  })

  it('raça porte P: o G nem aparece no Finalizar, nem no serviço a mais (Tata 30/12)', async () => {
    const u = userEvent.setup()
    const l = comExtras(lista())
    l.pets![1].raca = { porte_padrao: 'P' }
    for (const i of l.atendimentos.flatMap((a) => a.itens)) if (i.pet_id === 'p1') i.pet.raca = { nome: 'Shih Tzu', porte_padrao: 'P' }
    d.carregarDiaVan.mockResolvedValue(l)
    render(<MemoryRouter><VanDia /></MemoryRouter>)
    const b = within(await screen.findByRole('article', { name: 'Atendimento de Bruno' }))
    await u.click(b.getByRole('button', { name: 'Finalizar' }))
    const f = within(screen.getByRole('dialog', { name: 'Finalizar Bruno' }))
    await u.click(f.getByRole('button', { name: '+ Fiz outro serviço' }))
    await u.click(f.getByRole('combobox', { name: 'Pet' }))
    await u.click(f.getByRole('option', { name: 'Thor' }))
    await u.click(f.getByRole('combobox', { name: 'Serviço' }))
    await u.click(f.getByRole('option', { name: 'Hidratação' }))
    await u.click(f.getByRole('button', { name: 'Incluir' }))
    expect(f.getByText('+ Thor · Hidratação')).toBeInTheDocument()
    expect(f.queryByRole('checkbox', { name: / · G$/ })).not.toBeInTheDocument()
    expect(f.queryByText('G')).not.toBeInTheDocument()
  })

  it('anotação antiga do pet continua no card, mas a van não anota mais para sempre (Tata 23/12)', async () => {
    const l = lista()
    l.atendimentos[2].itens = [{ id: 'i9', pet_id: 'p9', feito: true, g: false, origem: 'agendado', servico: { nome: 'Banho' },
      pet: { nome: 'Thor', observacoes: null, nota_equipe: 'Morde na pata', raca: null } }]
    d.carregarDiaVan.mockResolvedValue(l)
    render(<MemoryRouter><VanDia /></MemoryRouter>)
    const m = within(await screen.findByRole('article', { name: 'Atendimento de Márcia' }))
    expect(m.getByText('Morde na pata')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Anotar/ })).not.toBeInTheDocument()
  })

  it('finalizado: nada de valor até tocar "Cliente pagou agora"; depois só o total e o atalho "Recebi"', async () => {
    const u = userEvent.setup()
    d.carregarDiaVan.mockResolvedValue(lista()) // Márcia, já finalizada no banco
    d.valorAReceber.mockResolvedValue(120)
    render(<MemoryRouter><VanDia /></MemoryRouter>)
    const m = within(await screen.findByRole('article', { name: 'Atendimento de Márcia' }))
    expect(d.valorAReceber).not.toHaveBeenCalled()
    expect(document.body.textContent).not.toMatch(/R\$/)
    await u.click(m.getByRole('button', { name: 'Cliente pagou agora' }))
    expect(await m.findByText('A receber: R$ 120,00')).toBeInTheDocument()
    expect(d.valorAReceber).toHaveBeenCalledWith('3')
    expect(m.getByRole('link', { name: 'Recebi' })).toHaveAttribute('href', '/van/caixa?recebi=3')
    // nenhum preço por serviço: só um valor na tela inteira
    expect(document.body.textContent?.match(/R\$/g)).toHaveLength(1)
    await u.click(m.getByRole('button', { name: 'Não pagou' }))
    expect(m.queryByText('A receber: R$ 120,00')).not.toBeInTheDocument()
    expect(m.getByRole('button', { name: 'Cliente pagou agora' })).toBeInTheDocument()
  })

  it('pagou agora com serviço sem preço: pede para confirmar com o Carlos', async () => {
    const u = userEvent.setup()
    d.carregarDiaVan.mockResolvedValue(lista())
    d.valorAReceber.mockResolvedValue(null)
    render(<MemoryRouter><VanDia /></MemoryRouter>)
    const m = within(await screen.findByRole('article', { name: 'Atendimento de Márcia' }))
    await u.click(m.getByRole('button', { name: 'Cliente pagou agora' }))
    expect(await m.findByText('Valor a confirmar com o Carlos.')).toBeInTheDocument()
  })

  it('pagou agora e o Finalizado ainda não foi enviado: avisa que o valor vem depois', async () => {
    const u = userEvent.setup()
    d.carregarDiaVan.mockResolvedValue(lista())
    render(<MemoryRouter><VanDia /></MemoryRouter>)
    const b = within(await screen.findByRole('article', { name: 'Atendimento de Bruno' }))
    await u.click(b.getByRole('button', { name: 'Finalizar' }))
    await u.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Confirmar Finalizado' }))
    await u.click(await b.findByRole('button', { name: 'Cliente pagou agora' }))
    expect(await b.findByText('O valor aparece quando o Finalizado for enviado.')).toBeInTheDocument()
    expect(d.valorAReceber).not.toHaveBeenCalled()
  })
})

describe('App da van · escala de hoje (só para ver; Tata 21/12: quem confirma é o Carlos)', () => {
  it('mostra quem está na van, sem botões de confirmar', async () => {
    d.carregarDiaVan.mockResolvedValue({
      ...lista(),
      escala: [
        { prestador_id: 'e2', funcao: 'tosador', confirmado_em: null },
        { prestador_id: 'e1', funcao: 'motorista', confirmado_em: null },
      ],
      equipe: [{ id: 'e1', nome: 'Leonardo', funcao: 'motorista' }, { id: 'e2', nome: 'José Bispo', funcao: 'tosador' }],
    })
    render(<MemoryRouter><VanDia /></MemoryRouter>)
    const e = within(await screen.findByRole('region', { name: 'Escala de hoje' }))
    expect(e.getByText(/Leonardo \(motorista\) e José Bispo \(tosador\)/)).toBeInTheDocument()
    expect(e.queryByRole('button')).not.toBeInTheDocument()
  })
})

describe('App da van · ações não aceitas (R33)', () => {
  it('finalização recusada volta ao estado do banco, marcada "não aceito"; tentar de novo e descartar', async () => {
    const u = userEvent.setup()
    let recusar = true
    const enviadas: string[] = []
    fila = new Fila({
      armazem: armazemMemoria(),
      enviar: async (f) => {
        enviadas.push(f)
        return recusar ? { data: null, error: { code: '22023', message: 'Marque pelo menos um serviço feito' } } : { data: 'aplicado', error: null }
      },
      renovarSessao: async () => true, usuarioAtual: async () => 'u1',
    })
    d.carregarDiaVan.mockResolvedValue(lista())
    render(<MemoryRouter><VanDia /></MemoryRouter>)
    const b = () => within(screen.getByRole('article', { name: 'Atendimento de Bruno' }))
    await screen.findByRole('article', { name: 'Atendimento de Bruno' })
    await u.click(b().getByRole('button', { name: 'Finalizar' }))
    await u.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Confirmar Finalizado' }))
    const nao = within(await screen.findByRole('region', { name: 'Não aceitas' }))
    expect(nao.getByText(/Marque pelo menos um serviço feito/)).toBeInTheDocument()
    expect(b().getByText('não aceito')).toBeInTheDocument()
    expect(b().getByRole('button', { name: 'Iniciar' })).toBeInTheDocument() // voltou ao estado do banco
    expect(screen.queryByRole('status', { name: 'A enviar' })).not.toBeInTheDocument()

    recusar = false
    await u.click(nao.getByRole('button', { name: 'Tentar de novo' }))
    await waitFor(() => expect(screen.queryByRole('region', { name: 'Não aceitas' })).not.toBeInTheDocument())
    expect(enviadas).toEqual(['finalizar_atendimento', 'finalizar_atendimento'])
  })

  it('descartar pede confirmação e tira da fila', async () => {
    const u = userEvent.setup()
    fila = new Fila({
      armazem: armazemMemoria(),
      enviar: async () => ({ data: null, error: { code: '22023', message: 'Atendimento não encontrado' } }),
      renovarSessao: async () => true, usuarioAtual: async () => 'u1',
    })
    d.carregarDiaVan.mockResolvedValue(lista())
    render(<MemoryRouter><VanDia /></MemoryRouter>)
    const b = within(await screen.findByRole('article', { name: 'Atendimento de Bruno' }))
    await u.click(b.getByRole('button', { name: 'Iniciar' }))
    const nao = within(await screen.findByRole('region', { name: 'Não aceitas' }))
    await u.click(nao.getByRole('button', { name: 'Descartar' }))
    expect(await fila.listar()).toHaveLength(1)
    await u.click(nao.getByRole('button', { name: 'Confirmar descarte' }))
    await waitFor(async () => expect(await fila.listar()).toHaveLength(0))
  })

  it('a van nunca usa as funções de valor do Carlos (previsto, gravado, ajuste, correção)', () => {
    for (const fonte of [fonteVanDia, fonteDadosVan]) {
      expect(fonte).not.toMatch(/valores_atendimentos|atendimento_item_valor|ajustar_valor_item|corrigir_atendimento_finalizado|valor_previsto|ValoresAtendimento|dados\/valores/)
    }
  })
})
