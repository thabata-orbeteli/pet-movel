/** Pedidos da equipe (U47): leitura da van (guardada no celular) e do Carlos (abertos, relatório e resolver). */
import { mensagemErro } from '../lib/erros'
import { exigirRede } from '../lib/conexao'
import { guardarLista, lerLista } from '../lib/fila'
import { DIAS_RESOLVIDO_VISIVEL, type AbaPedido, type Pedido } from '../lib/pedidosEquipe'
import { supabase } from '../lib/supabase'

function banco() {
  if (!supabase) throw new Error('O sistema ainda não está ligado ao banco.')
  return supabase
}
function ok<T>(r: { data: T | null; error: { code?: string; message?: string } | null }): T {
  if (r.error) throw new Error(mensagemErro(r.error))
  return r.data as T
}

type Opcao = { id: string; nome: string }
type PedidoBanco = {
  id: string; van_id: string; aba: AbaPedido; texto: string; quem_pediu: string | null; hora_celular: string
  resolvido_em: string | null; comentario_resolucao: string | null
}
type ReforcoBanco = { pedido_id: string; prestador_id: string; hora_celular: string }

const CAMPOS = 'id, van_id, aba, texto, quem_pediu, hora_celular, resolvido_em, comentario_resolucao'

function montar(pedidos: PedidoBanco[], reforcos: ReforcoBanco[], nomes: Opcao[]): Pedido[] {
  const nome = (id: string) => nomes.find((n) => n.id === id)?.nome ?? ''
  return pedidos.map((p) => ({
    id: p.id, vanId: p.van_id, aba: p.aba, texto: p.texto, quemPediu: p.quem_pediu, quemNome: p.quem_pediu ? nome(p.quem_pediu) : 'sem escala',
    hora: p.hora_celular, resolvidoEm: p.resolvido_em, comentario: p.comentario_resolucao,
    reforcos: reforcos.filter((r) => r.pedido_id === p.id).map((r) => ({ prestadorId: r.prestador_id, nome: nome(r.prestador_id), hora: r.hora_celular })),
  }))
}

export type DadosPedidosVan = {
  pedidos: Pedido[]
  /** equipe ativa (nomes) e quem está na escala da van hoje */
  equipe: Opcao[]
  escalados: string[]
  semSinal?: boolean
}

/** Pedidos da van: abertos e resolvidos nos últimos 7 dias. Sem sinal: o guardado no celular. */
export async function carregarPedidosVan(vanId: string, data: string): Promise<DadosPedidosVan> {
  const chave = `pedidos:${vanId}`
  try {
    exigirRede()
    const b = banco()
    const corte = new Date(Date.now() - DIAS_RESOLVIDO_VISIVEL * 86_400_000).toISOString()
    const [pd, eq, es] = await Promise.all([
      b.from('pedido_equipe').select(CAMPOS).eq('van_id', vanId).or(`resolvido_em.is.null,resolvido_em.gte.${corte}`),
      b.from('v_prestador_equipe').select('id, nome').order('nome'),
      b.from('escala').select('prestador_id').eq('van_id', vanId).eq('data', data),
    ])
    const pedidos = ok<PedidoBanco[]>(pd) ?? []
    const reforcos = pedidos.length
      ? ok<ReforcoBanco[]>(await b.from('pedido_equipe_reforco').select('pedido_id, prestador_id, hora_celular').in('pedido_id', pedidos.map((p) => p.id))) ?? []
      : []
    const equipe = ok<Opcao[]>(eq) ?? []
    const d: DadosPedidosVan = {
      pedidos: montar(pedidos, reforcos, equipe), equipe,
      escalados: (ok<{ prestador_id: string }[] | null>(es) ?? []).map((e) => e.prestador_id),
    }
    try { await guardarLista(chave, d) } catch { /* sem espaço no celular */ }
    return d
  } catch (e) {
    let g: { dados: DadosPedidosVan } | null = null
    try { g = await lerLista<DadosPedidosVan>(chave) } catch { /* sem IndexedDB */ }
    if (g) return { ...g.dados, escalados: [], semSinal: true }
    throw e
  }
}

export type DadosPedidosAdmin = { pedidos: Pedido[]; vans: Record<string, string> }

/** Carlos: abertos (todas as vans) ou, com período, todos os pedidos feitos entre `de` e `ate` (AAAA-MM-DD). */
export async function carregarPedidosAdmin(periodo?: { de: string; ate: string }): Promise<DadosPedidosAdmin> {
  const b = banco()
  let q = b.from('pedido_equipe').select(CAMPOS)
  q = periodo
    ? q.gte('hora_celular', `${periodo.de}T00:00:00-03:00`).lte('hora_celular', `${periodo.ate}T23:59:59.999-03:00`)
    : q.is('resolvido_em', null)
  const [pd, vs, ps] = await Promise.all([
    q.order('hora_celular'),
    b.from('van').select('id, nome').order('nome'),
    b.from('prestador').select('id, nome'),
  ])
  const pedidos = ok<PedidoBanco[]>(pd) ?? []
  const reforcos = pedidos.length
    ? ok<ReforcoBanco[]>(await b.from('pedido_equipe_reforco').select('pedido_id, prestador_id, hora_celular').in('pedido_id', pedidos.map((p) => p.id))) ?? []
    : []
  return {
    pedidos: montar(pedidos, reforcos, ok<Opcao[]>(ps) ?? []),
    vans: Object.fromEntries((ok<Opcao[]>(vs) ?? []).map((v) => [v.id, v.nome])),
  }
}

export async function resolverPedido(id: string, comentario: string): Promise<void> {
  ok(await banco().rpc('resolver_pedido_equipe', { p_pedido: id, p_comentario: comentario.trim() || null }))
}
