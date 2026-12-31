import { mensagemErro } from '../lib/erros'
import { somarDiasData } from '../lib/pontoAdmin'
import { pagamentoG, type ExtraSemana, type LinhaSemana, type ResumoSemana } from '../lib/semana'
import { supabase } from '../lib/supabase'

function banco() {
  if (!supabase) throw new Error('O sistema ainda não está ligado ao banco.')
  return supabase
}
function ok<T>(r: { data: T | null; error: { code?: string; message?: string } | null }): T {
  if (r.error) throw new Error(mensagemErro(r.error))
  return r.data as T
}

export type ComissaoSemana = {
  id: string
  valor: number
  pendente: boolean
  definida_pelo_carlos: boolean
  prestador_id: string | null
  data: string
  cliente: string
  van: string
  pet: string
  tipo: string
  /** G: numa linha própria; desde 30/11/2026 pago na própria semana (antes: último sábado do mês, R65) */
  g: boolean
}
export type ValeSemana = { id: string; prestador_id: string; data: string; valor: number; origem: 'caixa' | 'carlos'; obs: string | null
  /** segunda-feira da semana seguinte, quando o Carlos passou o desconto para lá (Thábata 29/12); vazio = semana do dia */
  descontar_em?: string | null }
export type PessoaBanhoTosa = { id: string; nome: string; funcao: 'banhista' | 'tosador'; ativo: boolean }

export type DadosSemana = {
  resumo: ResumoSemana
  /** prestador → nome de quem marcou o pago */
  pagoPor: Record<string, string>
  /** comissões dos atendimentos finalizados da semana (pendentes e de cada pessoa) (com os G da semana) */
  comissoes: ComissaoSemana[]
  /** vales que valem (não apagados) da semana */
  vales: ValeSemana[]
  /** quem pode receber comissão (banho e tosa) */
  banhoTosa: PessoaBanhoTosa[]
  /** prestadores ativos (todas as funções, menos o dono sem custo), para lançar vale ou extra a quem ainda não está na semana */
  ativos: { id: string; nome: string }[]
}

type LinhaComissao = Omit<ComissaoSemana, 'data' | 'cliente' | 'van' | 'pet' | 'tipo' | 'g'> & {
  pet: { nome: string } | null
  tipo: { nome: string; marcada_pela_equipe: boolean } | null
  atendimento: { data: string; cliente: { nome: string } | null; van: { nome: string } | null }
}

type LinhaPago = { prestador_id: string; pagador: { nome: string } | null }

/**
 * Semana de pagamento (`semana` = segunda-feira; vai do domingo anterior ao sábado) com quem pagou cada
 * pessoa, as comissões e os vales da semana. Só o admin.
 */
export async function carregarSemana(semana: string): Promise<DadosSemana> {
  const b = banco()
  const de = somarDiasData(semana, -1)
  const ate = somarDiasData(semana, 5)
  const [r, sp, cm, vl, pr, ex, rv] = await Promise.all([
    b.rpc('resumo_semana', { p_semana: semana }),
    b.from('semana_pagamento').select('prestador_id, pagador:usuario!semana_pagamento_pago_por_fkey(nome)')
      .eq('semana', semana).not('pago_em', 'is', null),
    b.from('comissao')
      .select('id, valor, pendente, definida_pelo_carlos, prestador_id, pet!comissao_pet_id_fkey(nome), tipo:tipo_comissao!comissao_tipo_comissao_id_fkey(nome, marcada_pela_equipe), atendimento!comissao_atendimento_id_fkey!inner(data, situacao, cliente!atendimento_cliente_id_fkey(nome), van!atendimento_van_id_fkey(nome))')
      // desde 6 semanas antes: G antigos pagos no último sábado do mês (R65, até 29/11/2026)
      .eq('atendimento.situacao', 'finalizado').gte('atendimento.data', somarDiasData(de, -42)).lte('atendimento.data', ate),
    b.from('vale').select('id, prestador_id, data, valor, origem, obs, descontar_em').is('apagado_em', null)
      // os da semana e os da semana anterior que descontam nesta
      .or(`and(data.gte.${de},data.lte.${ate}),descontar_em.eq.${semana}`).order('data'),
    b.from('prestador').select('id, nome, funcao, ativo, sem_custo, forma_pagamento').order('nome').order('id'),
    b.from('semana_pagamento').select('prestador_id, van_id, extras:semana_extra!semana_extra_semana_pagamento_id_fkey(id, valor, motivo, created_at)').eq('semana', semana),
    b.from('reserva_movimento').select('data, valor, reserva:reserva!reserva_movimento_reserva_id_fkey!inner(prestador_id)')
      .eq('tipo', 'usado').gte('data', de).lte('data', ate).order('data').order('created_at'),
  ])
  const pagoPor: Record<string, string> = {}
  for (const l of ok(sp) as unknown as LinhaPago[]) if (l.pagador) pagoPor[l.prestador_id] = l.pagador.nome
  const comissoes = (ok(cm) as unknown as LinhaComissao[]).map((c) => ({
    id: c.id, valor: Number(c.valor), pendente: c.pendente, definida_pelo_carlos: c.definida_pelo_carlos,
    prestador_id: c.prestador_id, data: c.atendimento.data, cliente: c.atendimento.cliente?.nome ?? '—',
    van: c.atendimento.van?.nome ?? '—', pet: c.pet?.nome ?? '—', tipo: c.tipo?.nome ?? '—',
    g: c.tipo?.marcada_pela_equipe ?? false,
  })).filter((c) => (c.data >= de && c.data <= ate) || (c.g && pagamentoG(c.data) >= de && pagamentoG(c.data) <= ate))
    .sort((a, b2) => a.data.localeCompare(b2.data) || a.cliente.localeCompare(b2.cliente))
  const vales = (ok(vl) as ValeSemana[]).map((v) => ({ ...v, valor: Number(v.valor) }))
  const prestadores = ok(pr) as (Cadastro & { ativo: boolean; sem_custo?: boolean })[]
  // extras um a um (vários por pessoa; Thábata 18/12/2026) e a van deles
  type LinhaExtras = { prestador_id: string; van_id: string | null; extras: (ExtraSemana & { created_at: string })[] }
  const porPessoa = new Map((ok(ex) as unknown as LinhaExtras[]).map((x) => [x.prestador_id, x]))
  const resumo = ok(r) as ResumoSemana
  resumo.pessoas = resumo.pessoas.map((p) => {
    const x = porPessoa.get(p.prestador_id)
    const extras = (x?.extras ?? []).slice().sort((a, b2) => a.created_at.localeCompare(b2.created_at) || a.id.localeCompare(b2.id))
      .map((e) => ({ id: e.id, valor: Number(e.valor), motivo: e.motivo }))
    const vales_anteriores = vales.filter((v) => v.prestador_id === p.prestador_id && v.descontar_em === semana)
      .map(({ data, valor }) => ({ data, valor }))
    const vales_adiados = vales.filter((v) => v.prestador_id === p.prestador_id && v.descontar_em && v.descontar_em !== semana)
      .map(({ data, valor }) => ({ data, valor }))
    return { ...p, extras, van_extra: x?.van_id ?? null, vales_anteriores, vales_adiados }
  })
  const usos = (ok(rv) as unknown as { data: string; valor: number; reserva: { prestador_id: string } }[])
    .map((u) => ({ prestador_id: u.reserva.prestador_id, data: u.data, valor: Number(u.valor) }))
  resumo.pessoas = juntarReservas(resumo.pessoas, usos, prestadores,
    vales.filter((v) => v.descontar_em && v.descontar_em !== semana).map((v) => v.prestador_id))
  return {
    resumo, pagoPor, comissoes, vales,
    banhoTosa: prestadores.filter((p): p is Cadastro & PessoaBanhoTosa => p.funcao !== 'motorista'),
    ativos: prestadores.filter((p) => p.ativo && !p.sem_custo).map((p) => ({ id: p.id, nome: p.nome })),
  }
}

type Cadastro = { id: string; nome: string; funcao: LinhaSemana['funcao']; forma_pagamento: LinhaSemana['forma_pagamento'] }

/**
 * Junta a reserva de férias usada na semana a cada pessoa; quem está de férias e não trabalhou entra zerado.
 * Também entra zerado quem só tem vale passado para a semana seguinte (`comValeAdiado`), para o vale não sumir da tela.
 */
export function juntarReservas(
  pessoas: LinhaSemana[], usos: { prestador_id: string; data: string; valor: number }[], cadastro: Cadastro[],
  comValeAdiado: string[] = [],
): LinhaSemana[] {
  const de = (id: string) => usos.filter((u) => u.prestador_id === id).map(({ data, valor }) => ({ data, valor }))
  const naSemana = new Set(pessoas.map((p) => p.prestador_id))
  const deFerias = cadastro.filter((c) => !naSemana.has(c.id) && (usos.some((u) => u.prestador_id === c.id) || comValeAdiado.includes(c.id)))
    .map((c): LinhaSemana => ({
      prestador_id: c.id, nome: c.nome, funcao: c.funcao, forma_pagamento: c.forma_pagamento, diarias: 0, valor_diarias: 0,
      minutos: 0, valor_horas: 0, comissoes: 0, vales: 0, base: 0, extra: 0, motivo_extra: null, reservas: de(c.id),
      so_reserva: true, ajuste: 0, motivo_ajuste: null, ajuste_auto: 0, ajuste_semanas: [], total: 0, pago_em: null,
      congelado: false, sem_valor: false, ponto_pendente: false, van_avisou_diferenca: false, trabalhando_hoje: false, dias: [],
    }))
  return [...pessoas.map((p) => ({ ...p, reservas: de(p.prestador_id) })), ...deFerias]
}

/** Quem recebe e quanto (0 = sem comissão); fica registrado e não muda com correção da escala. */
export async function definirComissao(comissao: string, prestador: string, valor: number): Promise<void> {
  ok(await banco().rpc('definir_comissao', { p_comissao: comissao, p_prestador: prestador, p_valor: valor }))
}

/** Vale do Carlos, sem van: é adiantamento, o custo fica na van em que a pessoa trabalhou (Tata 31/12). */
export async function lancarVale(prestador: string, data: string, valor: number, obs: string, proximaSemana = false): Promise<void> {
  ok(await banco().rpc('lancar_vale', { p_prestador: prestador, p_data: data, p_valor: valor, p_obs: obs || null,
    p_proxima_semana: proximaSemana }))
}

/** Passa o desconto do vale para a semana seguinte, ou volta para a semana do dia dele (Thábata 29/12). */
export async function adiarVale(vale: string, adiar: boolean): Promise<void> {
  ok(await banco().rpc('adiar_vale', { p_vale: vale, p_adiar: adiar }))
}

/** Vans ativas, para o Carlos escolher a van do vale e do extra (R55). */
export async function listarVansAtivas(): Promise<{ id: string; nome: string }[]> {
  return ok(await banco().from('van').select('id, nome').eq('ativa', true).order('nome')) as { id: string; nome: string }[]
}

export async function apagarVale(vale: string, motivo: string): Promise<void> {
  ok(await banco().rpc('apagar_vale', { p_vale: vale, p_motivo: motivo }))
}

/** Lança mais um extra (valor e motivo). `van`: onde os extras da semana entram no resultado (R55). */
export async function adicionarExtra(prestador: string, semana: string, valor: number, motivo: string, van: string): Promise<void> {
  ok(await banco().rpc('adicionar_extra', { p_prestador: prestador, p_semana: semana, p_valor: valor, p_motivo: motivo, p_van: van }))
}

/** Tira um extra (semana em aberto). */
export async function removerExtra(extra: string): Promise<void> {
  ok(await banco().rpc('remover_extra', { p_extra: extra }))
}

/** Troca todos os extras da semana por um só (0 = tira todos). `van`: obrigatória quando há extra. */
export async function definirExtra(prestador: string, semana: string, valor: number, motivo: string, van: string | null): Promise<void> {
  ok(await banco().rpc('definir_extra', { p_prestador: prestador, p_semana: semana, p_valor: valor, p_motivo: motivo, p_van: van }))
}

/** `total`: o total que a tela mostrou; o banco recusa se mudou. */
export async function marcarPago(prestador: string, semana: string, total: number): Promise<void> {
  ok(await banco().rpc('marcar_pago', { p_prestador: prestador, p_semana: semana, p_total: total }))
}

export type ResultadoTodos = { pagos: number; pulados: { nome: string; motivo: string }[] }

export async function marcarTodosPagos(semana: string): Promise<ResultadoTodos> {
  return ok(await banco().rpc('marcar_todos_pagos', { p_semana: semana })) as ResultadoTodos
}

export async function desmarcarPago(prestador: string, semana: string, motivo: string): Promise<void> {
  ok(await banco().rpc('desmarcar_pago', { p_prestador: prestador, p_semana: semana, p_motivo: motivo }))
}

/** WhatsApp de cada prestador (para o extrato da semana). Só o admin lê. */
/** E-mail de cada prestador (opcional), para "Enviar por e-mail". */
export async function carregarEmailsPrestadores(): Promise<Record<string, string | null>> {
  const linhas = ok(await banco().from('prestador').select('id, email')) as { id: string; email: string | null }[]
  return Object.fromEntries(linhas.map((l) => [l.id, l.email]))
}

export async function carregarWhatsApps(): Promise<Record<string, string | null>> {
  const linhas = ok(await banco().from('prestador').select('id, whatsapp')) as { id: string; whatsapp: string | null }[]
  return Object.fromEntries(linhas.map((l) => [l.id, l.whatsapp]))
}
