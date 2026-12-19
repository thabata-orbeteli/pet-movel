import { render, screen, waitFor, within } from '@testing-library/react'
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
vi.mock('../auth/sessao', () => ({ useSessao: () => ({ usuario: { id: 'u1', nome: 'VAN 01', perfil: 'van', van_id: 'v1' } }) }))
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

  it('Suporte: sem o No local, a opção é "Cliente demorando"; depois de finalizado, "Cliente não veio buscar" sem acender', async () => {
    const u = userEvent.setup()
    d.carregarDiaVan.mockResolvedValue(lista())
    render(<MemoryRouter><VanDia /></MemoryRouter>)
    const b = () => within(screen.getByRole('article', { name: 'Atendimento de Bruno' }))
    await screen.findByRole('article', { name: 'Atendimento de Bruno' })
    expect(b().queryByRole('button', { name: /Avisar o Carlos/ })).not.toBeInTheDocument()
    await u.click(b().getByRole('button', { name: 'Suporte' }))
    await u.click(b().getByRole('button', { name: 'Cliente demorando' }))
    await waitFor(async () => expect(await enfileiradas()).toEqual(['1:avisar_carlos']))
    expect((await fila.listar())[0].args.p_dados).toEqual({ motivo: 'Cliente demorando' })
    // depois do Finalizado, a espera é para buscar, mas o Suporte não fica amarelo em todo card finalizado
    const m = within(screen.getByRole('article', { name: 'Atendimento de Márcia' }))
    expect(m.getByRole('button', { name: 'Suporte' })).not.toHaveClass('bg-amarelo')
    await u.click(m.getByRole('button', { name: 'Suporte' }))
    expect(m.getByRole('button', { name: 'Cliente não veio buscar' })).toBeInTheDocument()
  })

  it('Suporte: "Outro problema" manda o texto escrito ao Carlos', async () => {
    const u = userEvent.setup()
    d.carregarDiaVan.mockResolvedValue(lista())
    render(<MemoryRouter><VanDia /></MemoryRouter>)
    const b = within(await screen.findByRole('article', { name: 'Atendimento de Bruno' }))
    await u.click(b.getByRole('button', { name: 'Suporte' }))
    await u.click(b.getByRole('button', { name: 'Outro problema' }))
    expect(b.getByRole('button', { name: 'Enviar para o Carlos' })).toBeDisabled()
    await u.type(b.getByLabelText('O que aconteceu?'), 'Portaria não deixa subir')
    await u.click(b.getByRole('button', { name: 'Enviar para o Carlos' }))
    await waitFor(async () => expect(await enfileiradas()).toEqual(['1:avisar_carlos']))
    expect((await fila.listar())[0].args.p_dados).toEqual({ motivo: 'Portaria não deixa subir' })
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
    // finalizado e cancelado não têm o botão
    const m = within(screen.getByRole('article', { name: 'Atendimento de Márcia' }))
    await u.click(m.getByRole('button', { name: 'Suporte' }))
    expect(m.queryByRole('button', { name: 'Pedir zona azul' })).not.toBeInTheDocument()
    await u.click(b().getByRole('button', { name: 'Suporte' }))
    await u.click(b().getByRole('button', { name: 'Pedir zona azul' }))
    await waitFor(() => expect(b().getByText('Zona azul: pedido a enviar')).toBeInTheDocument())
    await u.click(b().getByRole('button', { name: 'Suporte' }))
    expect(b().queryByRole('button', { name: 'Pedir zona azul' })).not.toBeInTheDocument()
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
    await u.click(b().getByRole('button', { name: 'Suporte' }))
    await u.click(b().getByRole('button', { name: 'Pedir zona azul' }))
    await waitFor(() => expect(b().getByText(/^✓ Zona azul: pedido enviado às \d{2}:\d{2}$/)).toBeInTheDocument())
    expect(enviar).toHaveBeenCalledWith('pedir_zona_azul', expect.objectContaining({ p_atendimento: '1' }))
    r.unmount()

    // pedido de 31 minutos atrás (guardado no celular): pode pedir de novo
    localStorage.setItem('zona-azul-pedidos', JSON.stringify({ 1: Date.now() - 31 * 60_000 }))
    render(<MemoryRouter><VanDia /></MemoryRouter>)
    const b2 = within(await screen.findByRole('article', { name: 'Atendimento de Bruno' }))
    await u.click(b2.getByRole('button', { name: 'Suporte' }))
    expect(b2.getByRole('button', { name: 'Pedir zona azul' })).toBeInTheDocument()
  })
})

describe('App da van · finalização (T30)', () => {
  const comExtras = (l: ListaDia): ListaDia => ({
    ...l,
    pets: [{ id: 'p1', nome: 'Luna', cliente_id: 'c1' }, { id: 'p9', nome: 'Thor', cliente_id: 'c1' }, { id: 'px', nome: 'Rex', cliente_id: 'c2' }],
    servicos: [{ id: 's1', nome: 'Banho' }, { id: 's3', nome: 'Hidratação' }],
  })

  it('serviço a mais (pet do cliente), G por pet e recado vão na finalização, sem nenhum valor na tela', async () => {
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
    await u.type(f.getByRole('textbox', { name: 'Recado para o Carlos (opcional)' }), 'Estava com pulga')
    expect(screen.getByRole('dialog').textContent).not.toMatch(/R\$|comiss/i)
    await u.click(f.getByRole('button', { name: 'Confirmar Finalizado' }))
    await waitFor(async () => expect(await fila.listar()).toHaveLength(1))
    expect((await fila.listar())[0].args).toMatchObject({
      p_atendimento: '1', p_itens_feitos: ['i1', 'i2'], p_a_mais: [{ pet_id: 'p9', servico_id: 's3' }],
      p_pets_g: ['p9'], p_recado: 'Estava com pulga', p_recado_problema: false,
    })
  })

  it('botão "Problema" só libera com recado escrito e marca o recado como problema (D-092)', async () => {
    const u = userEvent.setup()
    d.carregarDiaVan.mockResolvedValue(comExtras(lista()))
    render(<MemoryRouter><VanDia /></MemoryRouter>)
    const b = within(await screen.findByRole('article', { name: 'Atendimento de Bruno' }))
    await u.click(b.getByRole('button', { name: 'Finalizar' }))
    const f = within(screen.getByRole('dialog', { name: 'Finalizar Bruno' }))
    expect(f.getByRole('button', { name: '⚠ Problema' })).toBeDisabled()
    expect(f.getByText('Para marcar problema, escreva no recado o que aconteceu.')).toBeInTheDocument()
    await u.type(f.getByRole('textbox', { name: 'Recado para o Carlos (opcional)' }), 'Cão mordeu')
    const problema = f.getByRole('button', { name: '⚠ Problema' })
    expect(problema).toBeEnabled()
    expect(problema).toHaveAttribute('aria-pressed', 'false')
    await u.click(problema)
    expect(f.getByRole('button', { name: '⚠ Problema marcado' })).toHaveAttribute('aria-pressed', 'true')
    // apagou o recado: o problema desmarca junto
    const caixa = f.getByRole('textbox', { name: 'Recado para o Carlos (opcional)' })
    await u.clear(caixa)
    expect(f.getByRole('button', { name: '⚠ Problema' })).toBeDisabled()
    await u.type(caixa, 'Cão mordeu')
    expect(f.getByRole('button', { name: '⚠ Problema marcado' })).toHaveAttribute('aria-pressed', 'true')
    await u.click(f.getByRole('button', { name: 'Confirmar Finalizado' }))
    await waitFor(async () => expect(await fila.listar()).toHaveLength(1))
    expect((await fila.listar())[0].args).toMatchObject({ p_recado: 'Cão mordeu', p_recado_problema: true })
  })

  it('U49: anotação fixa do pet na finalização (com Problema, "Usar o recado") e no card finalizado', async () => {
    const u = userEvent.setup()
    const l = lista()
    l.atendimentos[2].itens = [{ id: 'i9', pet_id: 'p9', feito: true, g: false, origem: 'agendado', servico: { nome: 'Banho' },
      pet: { nome: 'Thor', observacoes: null, nota_equipe: 'Morde na pata', raca: null } }]
    d.carregarDiaVan.mockResolvedValue(l)
    render(<MemoryRouter><VanDia /></MemoryRouter>)
    const m = within(await screen.findByRole('article', { name: 'Atendimento de Márcia' }))
    expect(m.getByText('Morde na pata')).toBeInTheDocument()
    await u.click(m.getByRole('button', { name: 'Anotar no pet' }))
    const nota = m.getByRole('textbox', { name: 'Anotar para as próximas vezes (Thor)' })
    expect(nota).toHaveValue('Morde na pata')
    await u.clear(nota)
    await u.type(nota, 'Usar focinheira')
    await u.click(m.getByRole('button', { name: 'Salvar anotação' }))
    await waitFor(async () => expect((await fila.listar()).map((a) => a.funcao)).toEqual(['anotar_pet']))
    expect((await fila.listar())[0].args).toMatchObject({ p_atendimento: '3', p_pet: 'p9', p_texto: 'Usar focinheira' })
    expect(await m.findByText('Usar focinheira')).toBeInTheDocument()

    const b = within(screen.getByRole('article', { name: 'Atendimento de Bruno' }))
    await u.click(b.getByRole('button', { name: 'Finalizar' }))
    const f = within(screen.getByRole('dialog', { name: 'Finalizar Bruno' }))
    await u.type(f.getByRole('textbox', { name: 'Recado para o Carlos (opcional)' }), 'Cão mordeu')
    await u.click(f.getByRole('button', { name: '⚠ Problema' }))
    // com o Problema, o campo abre vazio com o recado como sugestão
    expect(f.getByRole('textbox', { name: 'Anotar para as próximas vezes: Luna (opcional)' })).toHaveValue('')
    await u.click(f.getByRole('button', { name: 'Usar o recado' }))
    await u.click(f.getByRole('button', { name: 'Confirmar Finalizado' }))
    await waitFor(async () => expect((await fila.listar()).map((a) => a.funcao).sort()).toEqual(['anotar_pet', 'anotar_pet', 'finalizar_atendimento']))
    expect((await fila.listar()).find((a) => a.funcao === 'anotar_pet' && a.args.p_atendimento === '1')!.args)
      .toMatchObject({ p_pet: 'p1', p_texto: 'Cão mordeu' })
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

describe('App da van · confirmação da escala (T31)', () => {
  const comEscala = (confirmado: string | null = null): ListaDia => ({
    ...lista(),
    escala: [
      { prestador_id: 'e2', funcao: 'tosador', confirmado_em: confirmado },
      { prestador_id: 'e1', funcao: 'motorista', confirmado_em: confirmado },
    ],
    equipe: [{ id: 'e1', nome: 'Leonardo', funcao: 'motorista' }, { id: 'e2', nome: 'José Bispo', funcao: 'tosador' }, { id: 'e3', nome: 'Larissa', funcao: 'banhista' }],
  })

  it('"Confere" vai pela fila com quem a van viu na escala', async () => {
    const u = userEvent.setup()
    d.carregarDiaVan.mockResolvedValue(comEscala())
    render(<MemoryRouter><VanDia /></MemoryRouter>)
    const e = within(await screen.findByRole('region', { name: 'Escala de hoje' }))
    expect(e.getByText(/Leonardo \(motorista\) e José Bispo \(tosador\)/)).toBeInTheDocument()
    await u.click(e.getByRole('button', { name: 'Confere' }))
    expect(await e.findByText('Confirmação a enviar')).toBeInTheDocument()
    const [a] = await fila.listar()
    expect(a.funcao).toBe('confirmar_escala')
    expect(a.args).toMatchObject({ p_confere: true, p_quem_esta: ['e2', 'e1'] })
    expect(a.args.p_data).toMatch(/^\d{4}-\d{2}-\d{2}$/)
  })

  it('"Está diferente": motorista e profissional em listas por função; o Carlos é avisado', async () => {
    const u = userEvent.setup()
    fila = new Fila({
      armazem: armazemMemoria(), enviar: async () => ({ data: 'aviso', error: null }),
      renovarSessao: async () => true, usuarioAtual: async () => 'u1',
    })
    d.carregarDiaVan.mockResolvedValue(comEscala())
    render(<MemoryRouter><VanDia /></MemoryRouter>)
    const e = within(await screen.findByRole('region', { name: 'Escala de hoje' }))
    await u.click(e.getByRole('button', { name: 'Está diferente' }))
    expect(e.getByRole('combobox', { name: 'Motorista' })).toHaveValue('Leonardo')
    expect(e.getByRole('combobox', { name: 'Profissional' })).toHaveValue('José Bispo')
    await u.click(e.getByRole('combobox', { name: 'Motorista' }))
    expect(e.queryByRole('option', { name: 'Larissa' })).toBeNull()
    await u.keyboard('{Escape}')
    await u.click(e.getByRole('combobox', { name: 'Profissional' }))
    expect(e.queryByRole('option', { name: 'Leonardo' })).toBeNull()
    await u.click(e.getByRole('option', { name: 'Larissa' }))
    await u.click(e.getByRole('button', { name: 'Avisar o Carlos' }))
    expect(await e.findByText('O Carlos foi avisado e vai ajustar.')).toBeInTheDocument()
  })

  it('escala mudou enquanto a van estava sem sinal: pede para conferir de novo', async () => {
    const u = userEvent.setup()
    fila = new Fila({
      armazem: armazemMemoria(), enviar: async () => ({ data: 'mudou', error: null }),
      renovarSessao: async () => true, usuarioAtual: async () => 'u1',
    })
    d.carregarDiaVan.mockResolvedValue(comEscala())
    render(<MemoryRouter><VanDia /></MemoryRouter>)
    const e = within(await screen.findByRole('region', { name: 'Escala de hoje' }))
    await u.click(e.getByRole('button', { name: 'Confere' }))
    expect(await e.findByText('O Carlos mudou a escala. Confira de novo.')).toBeInTheDocument()
    expect(e.getByRole('button', { name: 'Confere' })).toBeInTheDocument()
  })

  it('já confirmada: só mostra o ✓', async () => {
    d.carregarDiaVan.mockResolvedValue(comEscala('2026-12-03T10:00:00Z'))
    render(<MemoryRouter><VanDia /></MemoryRouter>)
    const e = within(await screen.findByRole('region', { name: 'Escala de hoje' }))
    expect(e.getByText('✓ Escala confirmada')).toBeInTheDocument()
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

describe('App da van · pode mandar descer (U48)', () => {
  it('botão próprio antes do No local; destacado quando o cliente demora; vai pela fila', async () => {
    const u = userEvent.setup()
    const l = lista()
    l.atendimentos[0].cliente.demora_descer = true
    d.carregarDiaVan.mockResolvedValue(l)
    render(<MemoryRouter><VanDia /></MemoryRouter>)
    const b = within(await screen.findByRole('article', { name: 'Atendimento de Bruno' }))
    expect(b.getByText('Costuma demorar para descer')).toBeInTheDocument()
    expect(b.getByRole('button', { name: 'Suporte' })).toHaveClass('bg-amarelo')
    // finalizado e cancelado não têm a opção
    const m = within(screen.getByRole('article', { name: 'Atendimento de Márcia' }))
    await u.click(m.getByRole('button', { name: 'Suporte' }))
    expect(m.queryByRole('button', { name: 'Pode mandar descer' })).not.toBeInTheDocument()
    await u.click(b.getByRole('button', { name: 'Suporte' }))
    await u.click(b.getByRole('button', { name: 'Pode mandar descer' }))
    await waitFor(() => expect(b.getByText('Pode mandar descer: aviso a enviar')).toBeInTheDocument())
    const [a] = await fila.listar()
    expect(a.args).toEqual({ p_id: a.id, p_atendimento: '1', p_tipo: 'mandar_descer', p_hora_celular: a.hora, p_dados: {} })
    // não muda a situação do card
    expect(b.queryByText(/em andamento/i)).not.toBeInTheDocument()
  })

  it('sem destaque para quem não demora; some depois do No local; "avisado às" por 15 min', async () => {
    const l = lista()
    l.atendimentos[0].mandar_descer_em = new Date(Date.now() - 5 * 60_000).toISOString()
    d.carregarDiaVan.mockResolvedValue(l)
    render(<MemoryRouter><VanDia /></MemoryRouter>)
    const b = within(await screen.findByRole('article', { name: 'Atendimento de Bruno' }))
    expect(b.getByText(/^✓ Pode mandar descer: avisado às \d\d:\d\d$/)).toBeInTheDocument()
    await userEvent.setup().click(b.getByRole('button', { name: 'Suporte' }))
    expect(b.queryByRole('button', { name: 'Pode mandar descer' })).not.toBeInTheDocument()
    expect(b.queryByText('Costuma demorar para descer')).not.toBeInTheDocument()
  })
})
