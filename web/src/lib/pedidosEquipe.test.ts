import { describe, expect, it } from 'vitest'
import { aplicarPendentes, diasAteResolver, linhasRelatorio, pedidosDaAba, textoVezes, type Pedido } from './pedidosEquipe'

const p = (x: Partial<Pedido>): Pedido => ({
  id: 'p1', vanId: 'v1', aba: 'reposicao', texto: 'Shampoo', quemPediu: 'a', quemNome: 'Angélica', hora: '2026-12-01T13:00:00Z',
  resolvidoEm: null, comentario: null, reforcos: [], ...x,
})

describe('pedidos da equipe (U47)', () => {
  it('"Também precisa": pedido 2x com nomes e dias', () => {
    expect(textoVezes(p({}))).toBeNull()
    expect(textoVezes(p({ reforcos: [{ prestadorId: 'l', nome: 'Larissa', hora: '2026-12-02T15:00:00Z' }] })))
      .toBe('pedido 2x (Angélica 01/12, Larissa 02/12)')
  })

  it('abertos primeiro; resolvido aparece por 7 dias; só a aba escolhida', () => {
    const agora = new Date('2026-12-13T12:00:00Z')
    const lista = [
      p({ id: 'r1', resolvidoEm: '2026-12-10T12:00:00Z' }),
      p({ id: 'r2', resolvidoEm: '2026-12-01T12:00:00Z' }),
      p({ id: 'a1', hora: '2026-12-05T12:00:00Z' }),
      p({ id: 'a2', hora: '2026-12-12T12:00:00Z' }),
      p({ id: 'x', aba: 'reparo' }),
    ]
    expect(pedidosDaAba(lista, 'reposicao', agora).map((x) => x.id)).toEqual(['a2', 'a1', 'r1'])
    expect(pedidosDaAba(lista, 'reparo', agora).map((x) => x.id)).toEqual(['x'])
  })

  it('o que está no celular entra na lista: novo, edição, reforço e apagado', () => {
    const nome = (id: string) => ({ a: 'Angélica', l: 'Larissa' })[id] ?? ''
    const lista = aplicarPendentes([p({}), p({ id: 'p2', texto: 'Pilha' })], [
      { id: 'n1', funcao: 'registrar_pedido_equipe', args: { p_id: 'n1', p_aba: 'reparo', p_texto: 'Torneira', p_quem: 'l' }, hora: '2026-12-03T10:00:00Z' },
      { id: 'e1', funcao: 'editar_pedido_equipe', args: { p_pedido: 'p1', p_texto: 'Shampoo 5 L' }, hora: '2026-12-03T10:01:00Z' },
      { id: 'f1', funcao: 'reforcar_pedido_equipe', args: { p_id: 'f1', p_pedido: 'p1', p_quem: 'l' }, hora: '2026-12-03T10:02:00Z' },
      { id: 'f2', funcao: 'reforcar_pedido_equipe', args: { p_id: 'f2', p_pedido: 'p1', p_quem: 'a' }, hora: '2026-12-03T10:03:00Z' },
      { id: 'd1', funcao: 'apagar_pedido_equipe', args: { p_pedido: 'p2' }, hora: '2026-12-03T10:04:00Z' },
    ], nome, 'v1')
    expect(lista.map((x) => x.id)).toEqual(['p1', 'n1'])
    expect(lista[0]).toMatchObject({ texto: 'Shampoo 5 L', aEnviar: true, reforcos: [{ prestadorId: 'l', nome: 'Larissa' }] })
    expect(lista[1]).toMatchObject({ aba: 'reparo', quemNome: 'Larissa', aEnviar: true })
  })

  it('relatório: dias até resolver, reforços e aberto', () => {
    expect(diasAteResolver(p({ hora: '2026-12-01T13:00:00Z', resolvidoEm: '2026-12-04T02:00:00Z' }))).toBe(2) // 03/12 em SP
    const linhas = linhasRelatorio([
      p({ resolvidoEm: '2026-12-03T13:00:00Z', comentario: 'Comprado', reforcos: [{ prestadorId: 'l', nome: 'Larissa', hora: '2026-12-02T15:00:00Z' }] }),
      p({ id: 'p2', aba: 'reparo', texto: 'Torneira', hora: '2026-12-02T13:00:00Z' }),
    ], { v1: 'Van 1' })
    expect(linhas[0]).toEqual(['Van 1', 'Reposição', 'Shampoo', 'Angélica', '01/12/2026, 10:00', 'Larissa 02/12', '03/12/2026, 10:00', 2, 'Comprado'])
    expect(linhas[1]).toEqual(['Van 1', 'Reparos', 'Torneira', 'Angélica', '02/12/2026, 10:00', null, 'aberto', null, null])
  })
})

describe('pedidosDoDia (Thábata 14/12)', () => {
  it('só os pedidos escritos no dia (horário de Brasília), da aba, mais recentes primeiro', async () => {
    const { pedidosDoDia } = await import('./pedidosEquipe')
    const p = (id: string, hora: string, aba: 'reposicao' | 'reparo' = 'reposicao') =>
      ({ id, vanId: 'v', aba, texto: id, quemPediu: 'a', quemNome: 'A', hora, resolvidoEm: null, comentario: null, reforcos: [] })
    const lista = [p('ontem', '2026-12-14T02:30:00Z'), p('cedo', '2026-12-14T11:00:00Z'), p('tarde', '2026-12-14T20:00:00Z'),
      p('reparo', '2026-12-14T12:00:00Z', 'reparo'), p('amanha', '2026-12-15T03:30:00Z')]
    expect(pedidosDoDia(lista, 'reposicao', '2026-12-14').map((x) => x.id)).toEqual(['tarde', 'cedo'])
  })
})
