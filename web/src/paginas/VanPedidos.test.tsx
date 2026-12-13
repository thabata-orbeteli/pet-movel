import 'fake-indexeddb/auto'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import * as dados from '../dados/pedidosEquipe'
import { Fila, armazemMemoria, type Enviar } from '../lib/fila'
import VanPedidos from './VanPedidos'

vi.mock('../dados/pedidosEquipe')
vi.mock('../auth/sessao', () => ({ useSessao: () => ({ usuario: { id: 'u1', nome: 'VAN 01', perfil: 'van', van_id: 'v1', empresa_id: 'e1' } }) }))
const d = vi.mocked(dados)

let fila: Fila
vi.mock('../lib/fila', async (original) => ({ ...(await original<typeof import('../lib/fila')>()), filaDaVan: () => fila }))
const semSinal: Enviar = async () => { throw new TypeError('Failed to fetch') }

const base = (): dados.DadosPedidosVan => ({
  pedidos: [
    { id: 'p1', vanId: 'v1', aba: 'reposicao', texto: 'Shampoo neutro', quemPediu: 'a', quemNome: 'Angélica', hora: '2026-12-01T13:00:00Z',
      resolvidoEm: null, comentario: null, reforcos: [{ prestadorId: 'l', nome: 'Larissa', hora: '2026-12-02T13:00:00Z' }] },
    { id: 'p2', vanId: 'v1', aba: 'reparo', texto: 'Torneira pingando', quemPediu: 'a', quemNome: 'Angélica', hora: '2026-12-02T13:00:00Z',
      resolvidoEm: null, comentario: null, reforcos: [] },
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
  it('abas Reposição e Reparos; "Também precisa" mostra quantas vezes', async () => {
    const u = userEvent.setup()
    abrir()
    const lista = within(await screen.findByRole('list', { name: 'Pedidos' }))
    expect(await lista.findByText('Shampoo neutro')).toBeInTheDocument()
    expect(lista.getByText('pedido 2x (Angélica 01/12, Larissa 02/12)')).toBeInTheDocument()
    expect(lista.queryByText('Torneira pingando')).not.toBeInTheDocument()
    await u.click(screen.getByRole('tab', { name: 'Reparos' }))
    expect(lista.getByText('Torneira pingando')).toBeInTheDocument()
  })

  it('pedido novo: só quem está na escala; vai pela fila e aparece "a enviar"', async () => {
    const u = userEvent.setup()
    abrir()
    const f = within(await screen.findByRole('region', { name: 'Novo pedido' }))
    await u.click(f.getByRole('button', { name: 'Pedir' }))
    expect(screen.getByRole('alert')).toHaveTextContent('Escolha quem está pedindo.')
    await u.click(f.getByRole('combobox', { name: 'Quem está pedindo' }))
    expect(f.queryByRole('option', { name: 'José' })).not.toBeInTheDocument()
    await u.click(f.getByRole('option', { name: 'Larissa' }))
    await u.type(f.getByLabelText('O que precisa'), 'Perfume de coco')
    await u.click(f.getByRole('button', { name: 'Pedir' }))
    const lista = within(screen.getByRole('list', { name: 'Pedidos' }))
    expect(await lista.findByText('Perfume de coco')).toBeInTheDocument()
    expect(lista.getByText(/Larissa · .* · a enviar/)).toBeInTheDocument()
    const [a] = await fila.listar()
    expect(a.funcao).toBe('registrar_pedido_equipe')
    expect(a.args).toMatchObject({ p_id: a.id, p_aba: 'reposicao', p_texto: 'Perfume de coco', p_quem: 'l', p_hora_celular: a.hora })
  })

  it('"Também precisa", editar e apagar vão pela fila', async () => {
    const u = userEvent.setup()
    abrir()
    const item = within(await screen.findByRole('listitem', { name: 'Pedido Shampoo neutro' }))
    await u.click(item.getByRole('button', { name: 'Também precisa' }))
    await u.click(item.getByRole('combobox', { name: 'Quem também precisa' }))
    expect(item.queryByRole('option', { name: 'Angélica' })).not.toBeInTheDocument()
    await u.click(item.getByRole('option', { name: 'Larissa' }))
    await u.click(item.getByRole('button', { name: 'Confirmar' }))
    await waitFor(async () => expect(await fila.listar()).toHaveLength(1))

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
    expect((await fila.listar()).map((x) => x.funcao)).toEqual(['reforcar_pedido_equipe', 'editar_pedido_equipe', 'apagar_pedido_equipe'])
    expect((await fila.listar())[0].args).toMatchObject({ p_pedido: 'p1', p_quem: 'l' })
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
