import { mensagemErro } from '../lib/erros'
import { exigirRede } from '../lib/conexao'
import { guardarLista, lerLista } from '../lib/fila'
import { somarDiasData } from '../lib/pontoAdmin'
import { supabase } from '../lib/supabase'
import { SUPRIMENTO, type CaixaVan, type Movimento, type TipoMovimento } from '../lib/caixa'

function banco() {
  if (!supabase) throw new Error('O sistema ainda não está ligado ao banco.')
  return supabase
}
function ok<T>(r: { data: T | null; error: { code?: string; message?: string } | null }): T {
  if (r.error) throw new Error(mensagemErro(r.error))
  return r.data as T
}

/** número do banco (numeric chega como texto) ou null */
const num = (x: number | string | null | undefined) => (x === null || x === undefined ? null : Number(x))

export type Opcao = { id: string; nome: string }
export type DadosCaixa = {
  caixa: CaixaVan | null
  movimentos: Movimento[]
  categorias: Opcao[]
  /** clientes atendidos hoje pela van (os que a van enxerga) */
  clientes: Opcao[]
  equipe: Opcao[]
  /** quem está na escala da van no dia (o vale pela van é só para essas pessoas, R54) */
  escalados?: string[]
  /** atendimento de hoje → cliente (para o "Recebi" que vem da lista do dia) */
  clienteDoAtendimento: Record<string, string>
  /** U46: gastos da van sem foto do cupom nos últimos 7 dias (para "Anexar cupom") */
  semCupom?: GastoSemCupom[]
  /** sem sinal: mostrando o que foi guardado no celular */
  semSinal?: boolean
}

export type GastoSemCupom = { id: string; valor: number; hora: string; descricao: string }

type MovBanco = {
  id: string; tipo: Movimento['tipo']; valor: number; hora_celular: string; descricao: string | null
  recebimento_de: 'avulso' | 'fatura' | null; prestador_id: string | null; foto: string | null; apos_fechamento: boolean
  categoria: { nome: string } | null; cliente: { nome: string } | null
}

/**
 * Caixa de hoje da van, movimentos e listas para os formulários. Nenhum preço de serviço.
 * Com sinal: guarda no celular. Sem sinal: devolve o guardado (marcado "sem sinal"), ou um caixa vazio
 * do dia (as listas vazias ainda deixam abrir o caixa e lançar pela fila).
 */
export async function carregarCaixa(vanId: string, data: string): Promise<DadosCaixa> {
  const chave = `caixa:${vanId}:${data}`
  try {
    exigirRede()
    const d = await buscarCaixa(vanId, data)
    try {
      await guardarLista(chave, d)
      await guardarLista(`caixa:listas:${vanId}`, { categorias: d.categorias, equipe: d.equipe })
    } catch { /* sem espaço no celular */ }
    return d
  } catch (e) {
    let g: { dados: DadosCaixa } | null = null
    try { g = await lerLista<DadosCaixa>(chave) } catch { /* sem IndexedDB */ }
    if (g) return { ...g.dados, semSinal: true }
    // dia novo sem nada guardado: usa as listas do último dia guardado, sem caixa
    let listas: { dados: { categorias: Opcao[]; equipe: Opcao[] } } | null = null
    try { listas = await lerLista(`caixa:listas:${vanId}`) } catch { /* sem IndexedDB */ }
    if (listas) {
      return { caixa: null, movimentos: [], categorias: listas.dados.categorias, clientes: [], equipe: listas.dados.equipe,
        clienteDoAtendimento: {}, semSinal: true }
    }
    throw e
  }
}

async function buscarCaixa(vanId: string, data: string): Promise<DadosCaixa> {
  const b = banco()
  const [cx, cat, at, eq, es, sc] = await Promise.all([
    b.from('caixa_van').select('id, data, saldo_inicial, fechado_em, equipe_conferiu_em, equipe_contado, equipe_saldo_calculado').eq('van_id', vanId).eq('data', data).maybeSingle(),
    b.from('categoria_gasto').select('id, nome:rotulo').eq('ativa', true).neq('uso', 'mes').order('ordem').order('rotulo'),
    b.from('atendimento').select('id, cliente!atendimento_cliente_id_fkey(id, nome)').eq('van_id', vanId).eq('data', data),
    b.from('v_prestador_equipe').select('id, nome').order('nome'),
    b.from('escala').select('prestador_id').eq('van_id', vanId).eq('data', data),
    b.from('movimento_caixa')
      .select('id, valor, hora_celular, descricao, categoria:categoria_gasto!movimento_caixa_categoria_gasto_id_fkey(nome:rotulo), caixa_van!movimento_caixa_caixa_van_id_fkey!inner(data, van_id)')
      .eq('tipo', 'gasto').is('foto', null).eq('caixa_van.van_id', vanId).gte('caixa_van.data', somarDiasData(data, -7))
      .order('hora_celular'),
  ])
  const caixa = ok<CaixaVan | null>(cx)
  const equipe = ok<Opcao[]>(eq)
  let movimentos: Movimento[] = []
  if (caixa) {
    const mv = ok(await b.from('movimento_caixa')
      .select('id, tipo, valor, hora_celular, descricao, recebimento_de, prestador_id, foto, apos_fechamento, categoria:categoria_gasto!movimento_caixa_categoria_gasto_id_fkey(nome:rotulo), cliente!movimento_caixa_cliente_id_fkey(nome)')
      .eq('caixa_van_id', caixa.id).order('hora_celular')) as unknown as MovBanco[]
    movimentos = mv.map((m) => ({
      id: m.id, tipo: m.tipo, valor: Number(m.valor), hora: m.hora_celular, aposFechamento: m.apos_fechamento,
      descricao: m.tipo === 'gasto'
        ? [m.categoria?.nome ?? 'Gasto', m.descricao, m.foto ? 'foto do cupom' : null].filter(Boolean).join(' · ')
        : m.tipo === 'recebimento'
          ? `Recebi · ${m.recebimento_de === 'fatura' ? 'fatura' : 'pagamento do dia'} · ${m.cliente?.nome ?? ''}`
          : m.tipo === 'dinheiro_carlos'
            ? [SUPRIMENTO, m.descricao].filter(Boolean).join(' · ')
            : `Vale · ${equipe.find((e) => e.id === m.prestador_id)?.nome ?? ''} · desconta no sábado`,
    }))
  }
  const clientes = new Map<string, string>()
  const clienteDoAtendimento: Record<string, string> = {}
  for (const a of ok(at) as unknown as { id: string; cliente: Opcao | null }[]) {
    if (!a.cliente) continue
    clientes.set(a.cliente.id, a.cliente.nome)
    clienteDoAtendimento[a.id] = a.cliente.id
  }
  return {
    caixa: caixa ? { ...caixa, saldo_inicial: Number(caixa.saldo_inicial), equipe_contado: num(caixa.equipe_contado),
      equipe_saldo_calculado: num(caixa.equipe_saldo_calculado) } : null,
    movimentos,
    categorias: ok<Opcao[]>(cat),
    clientes: [...clientes].map(([id, nome]) => ({ id, nome })).sort((x, y) => x.nome.localeCompare(y.nome, 'pt-BR')),
    equipe,
    escalados: (ok<{ prestador_id: string }[] | null>(es) ?? []).map((e) => e.prestador_id),
    clienteDoAtendimento,
    semCupom: (ok(sc) as unknown as { id: string; valor: number; hora_celular: string; descricao: string | null; categoria: { nome: string } | null }[])
      .map((m) => ({ id: m.id, valor: Number(m.valor), hora: m.hora_celular,
        descricao: [m.categoria?.nome ?? 'Gasto', m.descricao].filter(Boolean).join(' · ') })),
  }
}

export function assinarCaixa(vanId: string, aoMudar: () => void): () => void {
  if (!supabase) return () => {}
  const s = supabase
  const canal = s.channel(`caixa-${vanId}`)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'caixa_van', filter: `van_id=eq.${vanId}` }, aoMudar)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'movimento_caixa' }, aoMudar)
    .subscribe()
  return () => void s.removeChannel(canal)
}

// ---------------------------------------------------------------- admin: caixas do dia

/** Tempo real do admin: caixa aberto, conferido ou lançamento de qualquer van (junta os eventos seguidos). */
export function assinarCaixas(aoMudar: () => void, atrasoMs = 400): () => void {
  if (!supabase) return () => {}
  const s = supabase
  let espera: ReturnType<typeof setTimeout> | undefined
  const avisar = () => {
    clearTimeout(espera)
    espera = setTimeout(aoMudar, atrasoMs)
  }
  const canal = s.channel('caixas-admin')
    .on('postgres_changes', { event: '*', schema: 'public', table: 'caixa_van' }, avisar)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'movimento_caixa' }, avisar)
    .subscribe()
  return () => {
    clearTimeout(espera)
    void s.removeChannel(canal)
  }
}

export type MovimentoAdmin = {
  id: string; tipo: TipoMovimento; valor: number; hora: string; descricao: string; foto: string | null
  /** número da nota digitado pelo admin (gasto); com foto ou nota, o gasto vai para o contador */
  nf?: string | null
  /** chegou com o caixa já fechado: fora do saldo conferido até reabrir */
  aposFechamento: boolean
}
export type CaixaAdmin = {
  vanId: string; vanNome: string
  /** dia do caixa anterior da van (de onde vem o saldo inicial); null = primeiro caixa */
  diaAnterior?: string | null
  caixa: { id: string; saldo_inicial: number; fechado_em: string | null; saldo_conferido: number | null;
           saldo_calculado: number | null; reposicao: number | null; observacao: string | null
           reaberto_em: string | null; motivo_reabertura: string | null
           /** U17: última conferência da equipe */
           equipe_conferiu_em: string | null; equipe_contado: number | null; equipe_saldo_calculado: number | null } | null
  movimentos: MovimentoAdmin[]
}

type MovAdminBanco = {
  id: string; tipo: MovimentoAdmin['tipo']; valor: number; hora_celular: string; descricao: string | null; foto: string | null
  nf: string | null; apos_fechamento: boolean; recebimento_de: 'avulso' | 'fatura' | null; caixa_van_id: string
  categoria: { nome: string } | null; cliente: { nome: string } | null; prestador: { nome: string } | null
}

/** Caixas de todas as vans num dia, com os movimentos (o admin vê tudo). */
export async function carregarCaixasDoDia(data: string): Promise<CaixaAdmin[]> {
  const b = banco()
  const [vans, caixas] = await Promise.all([
    b.from('van').select('id, nome, ativa').order('nome'),
    b.from('caixa_van').select('id, van_id, saldo_inicial, fechado_em, saldo_conferido, saldo_calculado, reposicao, observacao, reaberto_em, motivo_reabertura, equipe_conferiu_em, equipe_contado, equipe_saldo_calculado').eq('data', data),
  ])
  const lista = ok<{ id: string; van_id: string; saldo_inicial: number; fechado_em: string | null; saldo_conferido: number | null;
    saldo_calculado: number | null; reposicao: number | null; observacao: string | null
    reaberto_em: string | null; motivo_reabertura: string | null
    equipe_conferiu_em: string | null; equipe_contado: number | null; equipe_saldo_calculado: number | null }[]>(caixas)
  const ids = lista.map((c) => c.id)
  const movs = ids.length
    ? ok(await b.from('movimento_caixa')
      .select('id, tipo, valor, hora_celular, descricao, foto, nf, apos_fechamento, recebimento_de, caixa_van_id, categoria:categoria_gasto!movimento_caixa_categoria_gasto_id_fkey(nome:rotulo), cliente!movimento_caixa_cliente_id_fkey(nome), prestador!movimento_caixa_prestador_id_fkey(nome)')
      .in('caixa_van_id', ids).order('hora_celular')) as unknown as MovAdminBanco[]
    : []
  // o "Sobrou de" vem do último caixa da van, que nem sempre é o de ontem
  const anteriores = new Map(await Promise.all(lista.map(async (c) => {
    const r = ok<{ data: string }[]>(await b.from('caixa_van').select('data').eq('van_id', c.van_id).lt('data', data)
      .order('data', { ascending: false }).limit(1))
    return [c.van_id, r[0]?.data ?? null] as const
  })))
  // van desativada continua aparecendo nos dias em que teve caixa: o histórico não some
  return ok<{ id: string; nome: string; ativa: boolean }[]>(vans).filter((v) => v.ativa || lista.some((x) => x.van_id === v.id)).map((v) => {
    const c = lista.find((x) => x.van_id === v.id) ?? null
    return {
      vanId: v.id, vanNome: v.nome, diaAnterior: anteriores.get(v.id) ?? null,
      caixa: c && { id: c.id, saldo_inicial: Number(c.saldo_inicial), fechado_em: c.fechado_em, saldo_conferido: num(c.saldo_conferido),
        saldo_calculado: num(c.saldo_calculado), reposicao: num(c.reposicao), observacao: c.observacao,
        reaberto_em: c.reaberto_em, motivo_reabertura: c.motivo_reabertura,
        equipe_conferiu_em: c.equipe_conferiu_em, equipe_contado: num(c.equipe_contado), equipe_saldo_calculado: num(c.equipe_saldo_calculado) },
      movimentos: movs.filter((m) => c && m.caixa_van_id === c.id).map((m) => ({
        id: m.id, tipo: m.tipo, valor: Number(m.valor), hora: m.hora_celular, foto: m.foto, nf: m.nf ?? null, aposFechamento: m.apos_fechamento,
        descricao: m.tipo === 'gasto'
          ? [m.categoria?.nome ?? 'Gasto', m.descricao].filter(Boolean).join(' · ')
          : m.tipo === 'recebimento'
            ? `Recebi · ${m.recebimento_de === 'fatura' ? 'fatura' : 'pagamento do dia'} · ${m.cliente?.nome ?? ''}`
            : m.tipo === 'dinheiro_carlos'
              ? [SUPRIMENTO, m.descricao].filter(Boolean).join(' · ')
              : `Vale · ${m.prestador?.nome ?? ''}`,
      })),
    }
  })
}

/** Número da nota de um gasto do caixa (só admin; vazio tira). Com foto ou nota, o gasto vai para o contador. */
export async function notaGastoCaixa(movimentoId: string, nf: string): Promise<void> {
  ok(await banco().rpc('nota_gasto_caixa', { p_movimento: movimentoId, p_nf: nf }))
}

/** Link temporário (1 hora) para ver a foto do cupom. */
export async function linkFoto(caminho: string): Promise<string> {
  const r = await banco().storage.from('cupons').createSignedUrl(caminho, 3600)
  if (r.error || !r.data) throw new Error('Não foi possível abrir a foto.')
  return r.data.signedUrl
}

export async function fecharCaixa(caixaId: string, saldoConferido: number | null, reposicao: number, observacao: string | null): Promise<void> {
  ok(await banco().rpc('fechar_caixa', {
    p_caixa: caixaId, p_saldo_conferido: saldoConferido, p_reposicao: reposicao, p_observacao: observacao,
  }))
}

/**
 * O Carlos lança o dinheiro que deixou numa van (U12). O id é gerado aqui: clique repetido com o mesmo id não
 * duplica. Caixa não aberto abre com o que sobrou no anterior; caixa fechado recusa (reabra antes).
 */
export async function lancarDinheiroCarlos(id: string, vanId: string, data: string, valor: number, observacao: string | null): Promise<void> {
  ok(await banco().rpc('lancar_dinheiro_carlos', {
    p_id: id, p_van: vanId, p_data: data, p_valor: valor, p_descricao: observacao,
  }))
}

/** Tipos que o Carlos lança em Caixas do dia em qualquer dia até hoje (U68); suprimento tem função própria. */
export type LancamentoCarlos =
  | { tipo: 'gasto'; categoria: string }
  | { tipo: 'recebimento'; cliente: string; de: 'avulso' | 'fatura' }
  | { tipo: 'vale'; prestador: string }

/**
 * U68: o Carlos lança gasto, recebimento ou vale num caixa de qualquer van e dia até hoje (dias que já passaram,
 * sem os limites da van). O id vem da tela: clique repetido não duplica. Recebimento já entra conferido.
 */
export async function lancarNoCaixa(id: string, vanId: string, data: string, valor: number, l: LancamentoCarlos,
                                    descricao: string | null): Promise<void> {
  ok(await banco().rpc('lancar_no_caixa', {
    p_id: id, p_van: vanId, p_data: data, p_tipo: l.tipo, p_valor: valor, p_descricao: descricao,
    p_categoria: l.tipo === 'gasto' ? l.categoria : null,
    p_cliente: l.tipo === 'recebimento' ? l.cliente : null,
    p_de: l.tipo === 'recebimento' ? l.de : null,
    p_prestador: l.tipo === 'vale' ? l.prestador : null,
  }))
}

/** U68: apaga gasto, recebimento (com o pagamento dele) ou suprimento de um caixa aberto. Vale sai pela semana de pagamento. */
export async function apagarLancamentoCaixa(movimentoId: string): Promise<void> {
  ok(await banco().rpc('apagar_lancamento_caixa', { p_movimento: movimentoId }))
}

/** Listas do formulário do Carlos: categorias de gasto da van e pessoas ativas. */
export async function listasLancamentoCarlos(): Promise<{ categorias: Opcao[]; pessoas: Opcao[] }> {
  const b = banco()
  const [cat, pes] = await Promise.all([
    b.from('categoria_gasto').select('id, nome:rotulo').eq('ativa', true).neq('uso', 'mes').order('ordem').order('rotulo'),
    b.from('prestador').select('id, nome').eq('ativo', true).eq('sem_custo', false).order('nome'),
  ])
  return { categorias: ok<Opcao[]>(cat), pessoas: ok<Opcao[]>(pes) }
}

/** O Carlos reabre um caixa fechado (motivo obrigatório; fica registrado). */
export async function reabrirCaixa(caixaId: string, motivo: string): Promise<void> {
  ok(await banco().rpc('reabrir_caixa', { p_caixa: caixaId, p_motivo: motivo }))
}

/**
 * Valor em aberto do cliente para o "+ Recebi" de fatura (T47): só o total, com sinal (negativo = crédito).
 * null = a van não tem valor para mostrar (cliente fora da lista dela ou fatura do mês ainda não gerada).
 * Sem sinal, lança erro: a tela diz que não deu para ver e o recebimento vai pela fila do mesmo jeito.
 */
export async function saldoEmAberto(clienteId: string): Promise<number | null> {
  const r = ok(await banco().rpc('saldo_em_aberto', { p_cliente: clienteId }))
  return r === null || r === undefined ? null : Number(r)
}
