import 'fake-indexeddb/auto'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import * as dados from '../dados/pedidosEquipe'
import { Fila, armazemMemoria, type Enviar } from '../lib/fila'
import VanPedidos from './VanPedidos'

vi.mock('../dados/pedidosEquipe')
vi.mock('../dados/itensReposicao', () => ({ itensReposicaoVan: async () => ['Repor shampoo', 'álcool', 'Adesivo'] }))
vi.mock('../auth/sessao', () => ({ useSessao: () => ({ usuario: { id: 'u1', nome: 'VAN 01', perfil: 'van', van_id: 'v1', empresa_id: 'e1' } }) }))
const d = vi.mocked(dados)

let fila: Fila
vi.mock('../lib/fila', async (original) => ({ ...(await original<typeof import('../lib/fila')>()), filaDaVan: () => fila }))
const semSinal: Enviar = async () => { throw new TypeError('Failed to fetch') }

const base = (): dados.DadosPedidosVan => ({
  pedidos: [
    { id: 'p1', vanId: 'v1', aba: 'reposicao', texto: 'Shampoo neutro', quemPediu: 'a', quemNome: 'Angélica', hora: new Date().toISOString(),
      resolvidoEm: null, comentario: null, reforcos: [] },
    { id: 'p2', vanId: 'v1', aba: 'reparo', texto: 'Torneira pingando', quemPediu: 'a', quemNome: 'Angélica', hora: new Date().toISOString(),
      resolvidoEm: null, comentario: null, reforcos: [] },
    { id: 'p0', vanId: 'v1', aba: 'reposicao', texto: 'Pedido de ontem', quemPediu: 'a', quemNome: 'Angélica',
      hora: new Date(Date.now() - 2 * 86_400_000).toISOString(), resolvidoEm: null, comentario: null, reforcos: [] },
  ],
  equipe: [{ id: 'a', nome: 'Angélica' }, { id: 'l', nome: 'Larissa' }, { id: 'j', nome: 'José' }],
  escalados: ['a', 'l'],
})

beforeEach(() => {
  vi.resetAllMocks()
  fila = new Fila({ armazem: armazemMemoria(), enviar: semSinal, renovarSessao: async () => true, usuarioAtual: async () => 'u1' })
  d.carregarPedidosVan.mockResolvedValue(base())
})

const abrir = () => render(<MemoryRouter><VanPedidos /></MemoryRouter>)

describe('Pedidos da equipe na van (U47)', () => {
  it('abas Reposição e Reparos; só os pedidos de hoje, sem "Também precisa"', async () => {
    const u = userEvent.setup()
    abrir()
    const lista = within(await screen.findByRole('list', { name: 'Pedidos' }))
    expect(await lista.findByText('Shampoo neutro')).toBeInTheDocument()
    expect(lista.queryByText('Pedido de ontem')).not.toBeInTheDocument()
    expect(lista.queryByRole('button', { name: 'Também precisa' })).not.toBeInTheDocument()
    expect(lista.queryByText('Torneira pingando')).not.toBeInTheDocument()
    await u.click(screen.getByRole('tab', { name: 'Reparos' }))
    expect(lista.getByText('Torneira pingando')).toBeInTheDocument()
  })

  it('Reposição: item pronto pede com um toque, sem dizer quem (U111)', async () => {
    const u = userEvent.setup()
    abrir()
    const f = within(await screen.findByRole('region', { name: 'Novo pedido' }))
    expect(f.queryByRole('combobox', { name: 'Quem está pedindo' })).not.toBeInTheDocument()
    await f.findByRole('button', { name: 'Pedir: Adesivo' })
    expect(f.getAllByRole('button', { name: /^Pedir: / }).map((b) => b.textContent)).toEqual(['Adesivo', 'álcool', 'Repor shampoo'])
    await u.click(f.getByRole('button', { name: 'Pedir: Adesivo' }))
    const lista = within(screen.getByRole('list', { name: 'Pedidos' }))
    expect(await lista.findByText('Adesivo')).toBeInTheDocument()
    expect(lista.queryByText(/Larissa/)).not.toBeInTheDocument()
    const [a] = await fila.listar()
    expect(a.funcao).toBe('registrar_pedido_equipe')
    expect(a.args).toMatchObject({ p_id: a.id, p_aba: 'reposicao', p_texto: 'Adesivo', p_quem: null, p_hora_celular: a.hora })
  })

  it('"+ Outro" abre o campo; vazio avisa; escrito vai pela fila "a enviar"', async () => {
    const u = userEvent.setup()
    abrir()
    const f = within(await screen.findByRole('region', { name: 'Novo pedido' }))
    expect(f.queryByLabelText('O que precisa')).not.toBeInTheDocument()
    await u.click(await f.findByRole('button', { name: '+ Outro' }))
    await u.click(f.getByRole('button', { name: 'Pedir' }))
    expect(screen.getByRole('alert')).toHaveTextContent('Escreva o que precisa.')
    await u.type(f.getByLabelText('O que precisa'), 'Perfume de coco')
    await u.click(f.getByRole('button', { name: 'Pedir' }))
    const lista = within(screen.getByRole('list', { name: 'Pedidos' }))
    expect(await lista.findByText('Perfume de coco')).toBeInTheDocument()
    expect(lista.getByText(/a enviar/)).toBeInTheDocument()
  })

  it('Reposição: um pedido por item por dia; o botão fica marcado e apagar libera (Tata 30/12)', async () => {
    const u = userEvent.setup()
    abrir()
    const f = within(await screen.findByRole('region', { name: 'Novo pedido' }))
    await u.dblClick(await f.findByRole('button', { name: 'Pedir: Adesivo' }))
    expect(await f.findByRole('button', { name: 'Adesivo: pedido hoje' })).toBeDisabled()
    expect(await fila.listar()).toHaveLength(1)

    await u.click(f.getByRole('button', { name: '+ Outro' }))
    await u.type(f.getByLabelText('O que precisa'), ' shampoo  NEUTRO')
    await u.click(f.getByRole('button', { name: 'Pedir' }))
    expect(f.getByRole('alert')).toHaveTextContent('já foi pedido hoje.')
    expect(await fila.listar()).toHaveLength(1)

    const item = within(screen.getByRole('listitem', { name: 'Pedido Adesivo' }))
    await u.click(item.getByRole('button', { name: 'Editar' }))
    await u.clear(item.getByLabelText('Pedido'))
    await u.type(item.getByLabelText('Pedido'), 'Shampoo neutro')
    await u.click(item.getByRole('button', { name: 'Guardar' }))
    expect(item.getByRole('alert')).toHaveTextContent('Shampoo neutro já foi pedido hoje.')
    await u.click(item.getByRole('button', { name: 'Voltar' }))

    await u.click(item.getByRole('button', { name: 'Apagar' }))
    await u.click(within(item.getByRole('group', { name: 'Apagar pedido' })).getByRole('button', { name: 'Apagar' }))
    expect(await f.findByRole('button', { name: 'Pedir: Adesivo' })).toBeEnabled()
  })

  it('entregue: o botão segue marcado enquanto a lista recarrega', async () => {
    fila = new Fila({ armazem: armazemMemoria(), enviar: async () => ({ data: 'aplicado', error: null }), renovarSessao: async () => true, usuarioAtual: async () => 'u1' })
    const u = userEvent.setup()
    abrir()
    const f = within(await screen.findByRole('region', { name: 'Novo pedido' }))
    const botao = await f.findByRole('button', { name: 'Pedir: Adesivo' })
    d.carregarPedidosVan.mockReturnValue(new Promise(() => {}))
    await u.click(botao)
    await waitFor(async () => expect(await fila.listar()).toHaveLength(0))
    expect(f.getByRole('button', { name: 'Adesivo: pedido hoje' })).toBeDisabled()
  })

  it('editar e apagar vão pela fila', async () => {
    const u = userEvent.setup()
    abrir()
    const item = within(await screen.findByRole('listitem', { name: 'Pedido Shampoo neutro' }))
    await u.click(item.getByRole('button', { name: 'Editar' }))
    const campo = item.getByLabelText('Pedido')
    await u.clear(campo)
    await u.type(campo, 'Shampoo neutro 5 L')
    await u.click(item.getByRole('button', { name: 'Guardar' }))
    expect(await screen.findByText('Shampoo neutro 5 L')).toBeInTheDocument()

    const item2 = within(screen.getByRole('listitem', { name: 'Pedido Shampoo neutro 5 L' }))
    await u.click(item2.getByRole('button', { name: 'Apagar' }))
    await u.click(within(item2.getByRole('group', { name: 'Apagar pedido' })).getByRole('button', { name: 'Apagar' }))
    await waitFor(() => expect(screen.queryByText('Shampoo neutro 5 L')).not.toBeInTheDocument())
    expect((await fila.listar()).map((x) => x.funcao)).toEqual(['editar_pedido_equipe', 'apagar_pedido_equipe'])
    expect((await fila.listar())[0].args).toMatchObject({ p_pedido: 'p1' })
  })

  it('resolvido: sem botões, com a data e o comentário', async () => {
    const b = base()
    b.pedidos[0] = { ...b.pedidos[0], resolvidoEm: new Date().toISOString(), comentario: 'Comprei' }
    d.carregarPedidosVan.mockResolvedValue(b)
    abrir()
    const item = within(await screen.findByRole('listitem', { name: 'Pedido Shampoo neutro' }))
    expect(item.getByText(/^Resolvido em .* · Comprei$/)).toBeInTheDocument()
    expect(item.queryByRole('button')).not.toBeInTheDocument()
  })
})
