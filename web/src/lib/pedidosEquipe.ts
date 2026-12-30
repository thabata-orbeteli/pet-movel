/** Pedidos da equipe (U47): abas "Reposição" e "Reparos", "Também precisa", fila offline e relatório. */
import type { Celula } from './planilha'

export type AbaPedido = 'reposicao' | 'reparo'
export const ABAS_PEDIDO: { valor: AbaPedido; rotulo: string }[] = [
  { valor: 'reposicao', rotulo: 'Reposição' },
  { valor: 'reparo', rotulo: 'Reparos' },
]
export const rotuloAba = (a: AbaPedido) => (a === 'reposicao' ? 'Reposição' : 'Reparos')

export const FUNCOES_PEDIDOS = ['registrar_pedido_equipe', 'editar_pedido_equipe', 'apagar_pedido_equipe', 'reforcar_pedido_equipe']

/** "Resolvido" continua aparecendo na van por 7 dias. */
export const DIAS_RESOLVIDO_VISIVEL = 7

export type Reforco = { prestadorId: string; nome: string; hora: string }
export type Pedido = {
  id: string; vanId: string; aba: AbaPedido; texto: string
  quemPediu: string | null; quemNome: string; hora: string
  resolvidoEm: string | null; comentario: string | null
  reforcos: Reforco[]
  /** ainda no celular (pedido novo, edição ou reforço) */
  aEnviar?: boolean
}

/** "01/12" no fuso de São Paulo. */
export function diaMes(iso: string): string {
  return new Date(iso).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit', timeZone: 'America/Sao_Paulo' })
}

/** "pedido 2x (Angélica 01/12, Larissa 02/12)"; nulo quando ninguém reforçou. */
export function textoVezes(p: Pick<Pedido, 'quemNome' | 'hora' | 'reforcos'>): string | null {
  if (p.reforcos.length === 0) return null
  const todos = [{ nome: p.quemNome, hora: p.hora }, ...[...p.reforcos].sort((a, b) => a.hora.localeCompare(b.hora))]
  return `pedido ${todos.length}x (${todos.map((r) => `${r.nome} ${diaMes(r.hora)}`).join(', ')})`
}

/** Pedidos de uma aba: abertos primeiro (mais recentes no topo), depois os resolvidos dos últimos 7 dias. */
export function pedidosDaAba(lista: Pedido[], aba: AbaPedido, agora = new Date()): Pedido[] {
  const corte = agora.getTime() - DIAS_RESOLVIDO_VISIVEL * 86_400_000
  const daAba = lista.filter((p) => p.aba === aba && (!p.resolvidoEm || new Date(p.resolvidoEm).getTime() >= corte))
  const recente = (a: Pedido, b: Pedido) => b.hora.localeCompare(a.hora)
  return [
    ...daAba.filter((p) => !p.resolvidoEm).sort(recente),
    ...daAba.filter((p) => p.resolvidoEm).sort((a, b) => (b.resolvidoEm ?? '').localeCompare(a.resolvidoEm ?? '')),
  ]
}

/** Dia (AAAA-MM-DD, horário de Brasília) de um instante. */
export function diaDoPedido(iso: string): string {
  return new Date(iso).toLocaleDateString('en-CA', { timeZone: 'America/Sao_Paulo' })
}

/**
 * Lista da van (Thábata 14/12): só os pedidos escritos hoje, mais recentes no topo. No dia seguinte a lista
 * começa vazia; o histórico e o "resolvido" ficam com o Carlos (tela Pedidos da equipe).
 */
export function pedidosDoDia(lista: Pedido[], aba: AbaPedido, data: string): Pedido[] {
  return lista.filter((p) => p.aba === aba && diaDoPedido(p.hora) === data).sort((a, b) => b.hora.localeCompare(a.hora))
}

const chaveItem = (t: string) => t.trim().replace(/\s+/g, ' ').toLocaleLowerCase('pt-BR')

/** Mesmo item já na lista do dia (Tata 30/12: um pedido por item por dia; o banco confere do mesmo jeito). */
export function jaPedido(lista: Pick<Pedido, 'id' | 'texto'>[], texto: string, menos?: string): boolean {
  return lista.some((p) => p.id !== menos && chaveItem(p.texto) === chaveItem(texto))
}

type Pendente = { id: string; funcao: string; args: Record<string, unknown>; hora: string }

/** Junta o que ainda está no celular aos pedidos do banco (pedido novo, edição, apagado, reforço). */
export function aplicarPendentes(pedidos: Pedido[], pendentes: Pendente[], nome: (id: string) => string, vanId: string): Pedido[] {
  let lista = pedidos.map((p) => ({ ...p, reforcos: [...p.reforcos] }))
  for (const a of [...pendentes].sort((x, y) => x.hora.localeCompare(y.hora))) {
    const pedido = String(a.args.p_pedido ?? '')
    if (a.funcao === 'registrar_pedido_equipe' && !lista.some((p) => p.id === a.args.p_id)) {
      const quem = String(a.args.p_quem)
      lista.push({ id: String(a.args.p_id), vanId, aba: a.args.p_aba as AbaPedido, texto: String(a.args.p_texto), quemPediu: quem,
        quemNome: nome(quem), hora: a.hora, resolvidoEm: null, comentario: null, reforcos: [], aEnviar: true })
    } else if (a.funcao === 'editar_pedido_equipe') {
      lista = lista.map((p) => (p.id === pedido ? { ...p, texto: String(a.args.p_texto), aEnviar: true } : p))
    } else if (a.funcao === 'apagar_pedido_equipe') {
      lista = lista.filter((p) => p.id !== pedido)
    } else if (a.funcao === 'reforcar_pedido_equipe') {
      const quem = String(a.args.p_quem)
      lista = lista.map((p) => (p.id === pedido && p.quemPediu !== quem && !p.reforcos.some((r) => r.prestadorId === quem)
        ? { ...p, reforcos: [...p.reforcos, { prestadorId: quem, nome: nome(quem), hora: a.hora }], aEnviar: true } : p))
    }
  }
  return lista
}

/** Dias corridos entre o pedido e a resolução (no fuso de São Paulo); nulo se aberto. */
export function diasAteResolver(p: Pick<Pedido, 'hora' | 'resolvidoEm'>): number | null {
  if (!p.resolvidoEm) return null
  const dia = (iso: string) => new Date(new Date(iso).toLocaleDateString('en-CA', { timeZone: 'America/Sao_Paulo' })).getTime()
  return Math.round((dia(p.resolvidoEm) - dia(p.hora)) / 86_400_000)
}

export const COLUNAS_RELATORIO = ['Van', 'Aba', 'Pedido', 'Quem pediu', 'Pedido em', 'Também precisa', 'Resolvido em', 'Dias até resolver', 'Comentário']

const dataHora = (iso: string) =>
  new Date(iso).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit', timeZone: 'America/Sao_Paulo' })

/** Linhas do relatório por período (tela e Excel). */
export function linhasRelatorio(pedidos: Pedido[], vans: Record<string, string>): Celula[][] {
  return [...pedidos].sort((a, b) => a.hora.localeCompare(b.hora)).map((p) => [
    vans[p.vanId] ?? '', rotuloAba(p.aba), p.texto, p.quemNome, dataHora(p.hora),
    p.reforcos.map((r) => `${r.nome} ${diaMes(r.hora)}`).join(', ') || null,
    p.resolvidoEm ? dataHora(p.resolvidoEm) : 'aberto', diasAteResolver(p), p.comentario,
  ])
}
