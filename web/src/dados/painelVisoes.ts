/** U117: o que cada visão do Painel (Dia, Semana, Mês) carrega. Uma parte que falha não derruba as outras. */
import type { Almoco, ServicoTempo } from '../lib/aoVivo'
import { mensagemErro } from '../lib/erros'
import { contarMensaisDoMes } from '../lib/encaixe'
import { inicioMes } from '../lib/fechamento'
import { feriadosSemResposta, perguntaSeTrabalha, type Abrangencia } from '../lib/feriados'
import type { MetaMes } from '../lib/meta'
import { buscarTudo } from '../lib/paginar'
import { diasParaAntecipar, ticketPorPet, type AtendimentoVagas, type DiaAntecipar, type PainelMesBanco } from '../lib/painel'
import { somarDias } from '../lib/planejamento'
import { supabase } from '../lib/supabase'
import { carregarCapacidade, carregarTemposReais } from './capacidade'
import type { Pesos } from '../lib/capacidade'
import { listarContasAPagar, type ContaPagar } from './contasPagar'
import { carregarHojeExtra, type HojeExtra } from './hojePainel'
import { carregarMeta } from './meta'
import { carregarPendencias, type PendenciasBanco } from './painel'
import { carregarDia, listarAvisos, type AvisoBanco, type Dia } from './planejamento'
import type { RelatorioGeral } from './relatorios'

function banco() {
  if (!supabase) throw new Error('O sistema ainda não está ligado ao banco.')
  return supabase
}
function ok<T>(r: { data: T | null; error: { code?: string; message?: string } | null }): T {
  if (r.error) throw new Error(mensagemErro(r.error))
  return r.data as T
}

const valor = <T,>(x: PromiseSettledResult<T>) => (x.status === 'fulfilled' ? x.value : null)
const falhas = (l: PromiseSettledResult<unknown>[]) =>
  [...new Set(l.flatMap((x) => (x.status === 'rejected' ? [String((x.reason as Error)?.message ?? x.reason)] : [])))]

// ---------------------------------------------------------------- Dia

export type Operacao = { servicos: ServicoTempo[]; almocos: Almoco[]; deslocamento: number | null }

/** Tempo dos serviços, almoço marcado no ponto e o deslocamento que a van já ensinou. */
async function carregarOperacao(hoje: string): Promise<Operacao> {
  const b = banco()
  const [servicos, pontos, tempos] = await Promise.all([
    b.from('servico').select('id, tempo_min, peso_capacidade'),
    b.from('ponto').select('van_id, saida_almoco, volta_almoco').eq('data', hoje).not('saida_almoco', 'is', null),
    carregarTemposReais().catch(() => null),
  ])
  // poucos trechos ainda não dizem nada: usa o padrão
  const d = tempos?.deslocamento
  return { servicos: ok<ServicoTempo[]>(servicos), almocos: ok<Almoco[]>(pontos), deslocamento: d && d.n >= 20 ? d.minutos : null }
}

export type EstadoCaixa = 'aberto' | 'fechado'

/** Caixa de hoje por van; van que não está aqui ainda não abriu o caixa (a mesma regra de Caixa das vans). */
async function caixasDeHoje(hoje: string): Promise<Record<string, EstadoCaixa>> {
  const l = ok<{ van_id: string; fechado_em: string | null }[]>(await banco().from('caixa_van').select('van_id, fechado_em').eq('data', hoje))
  return Object.fromEntries(l.map((c) => [c.van_id, c.fechado_em ? 'fechado' : 'aberto']))
}

async function ticketDoMes(mes: string): Promise<number | null> {
  const g = ok<RelatorioGeral>(await banco().rpc('relatorio_geral', { p_mes: mes }))
  return ticketPorPet(g.atual.faturamento, g.atual.pets_atendidos)
}

export type PainelDia = {
  dia: Dia | null
  operacao: Operacao | null
  pendencias: PendenciasBanco | null
  avisos: AvisoBanco[] | null
  extra: HojeExtra | null
  caixas: Record<string, EstadoCaixa> | null
  contas: ContaPagar[] | null
  meta: MetaMes | null
  ticketMes: number | null
  /** feriados dos próximos dias em que falta dizer se vai trabalhar */
  feriados: FeriadoSemResposta[] | null
  /** dias sem expediente ou feriado logo depois de hoje: o que vence neles é para pagar hoje */
  antecipar: DiaAntecipar[] | null
  /** feriados nacionais e estaduais, desde a semana passada: a conta de domingo pula esses dias */
  feriadosBanco: string[] | null
  erros: string[]
}

/** `clientes`: quantos já estão marcados no dia, para avisar ou mudar de dia se não for trabalhar */
export type FeriadoSemResposta = { data: string; nome: string; clientes: number }

/**
 * Feriados nacionais e estaduais dos próximos 7 dias sem "Vai trabalhar?" (fora os dias em que a empresa já não abre) e os
 * dias parados logo depois de hoje, para antecipar as contas.
 */
async function carregarProximosDias(hoje: string): Promise<{ semResposta: FeriadoSemResposta[]; antecipar: DiaAntecipar[]; feriadosBanco: string[] }> {
  const b = banco()
  const [f, e] = await Promise.all([
    b.from('feriado').select('data, nome, abrangencia, meio_expediente, trabalha').gte('data', somarDias(hoje, -7)).lte('data', somarDias(hoje, 14)).order('data').order('nome'),
    b.from('empresa').select('dias_trabalho').limit(1).maybeSingle(),
  ])
  const todos = ok<({ data: string; nome: string } & { abrangencia: Abrangencia; meio_expediente: boolean | null; trabalha: boolean | null })[]>(f)
  const diasTrabalho = ok<{ dias_trabalho: number[] | null } | null>(e)?.dias_trabalho
  const antecipar = diasParaAntecipar(hoje, diasTrabalho, todos)
  const feriadosBanco = todos.filter(perguntaSeTrabalha).map((x) => x.data)
  const faltam = feriadosSemResposta(todos.filter((x) => x.data >= hoje && x.data <= somarDias(hoje, 7)), diasTrabalho)
  if (!faltam.length) return { semResposta: [], antecipar, feriadosBanco }
  const marcados = ok<{ data: string; cliente_id: string }[]>(
    await b.from('atendimento').select('data, cliente_id').in('data', faltam.map((x) => x.data)).neq('situacao', 'cancelado'))
  return {
    antecipar, feriadosBanco,
    semResposta: faltam.map((x) => ({ ...x, clientes: new Set(marcados.filter((a) => a.data === x.data).map((a) => a.cliente_id)).size })),
  }
}

/** `financeiro` desligado: nem pede os números de dinheiro. */
export async function carregarPainelDia(hoje: string, financeiro: boolean): Promise<PainelDia> {
  const nada = Promise.resolve(null)
  const mes = inicioMes(hoje)
  const [d, o, p, a, e, c, ct, m, t, f] = await Promise.allSettled([
    carregarDia(hoje), carregarOperacao(hoje), carregarPendencias(), listarAvisos(), carregarHojeExtra(hoje), caixasDeHoje(hoje),
    financeiro ? listarContasAPagar() : nada, financeiro ? carregarMeta(mes) : nada, financeiro ? ticketDoMes(mes) : nada,
    carregarProximosDias(hoje),
  ])
  return {
    dia: valor(d), operacao: valor(o), pendencias: valor(p), avisos: valor(a), extra: valor(e), caixas: valor(c),
    contas: valor(ct), meta: valor(m), ticketMes: valor(t), feriados: valor(f)?.semResposta ?? null, antecipar: valor(f)?.antecipar ?? null, feriadosBanco: valor(f)?.feriadosBanco ?? null,
    erros: falhas([d, o, p, a, e, c, ct, m, t, f]),
  }
}

// ---------------------------------------------------------------- Semana

export type VagasBanco = {
  vans: { id: string; nome: string; limite_pets: number | null }[]
  atendimentos: AtendimentoVagas[]
  escala: { data: string; van_id: string }[]
  feriados: { data: string; nome: string; abrangencia: string; meio_expediente: boolean | null; trabalha?: boolean | null }[]
  diasTrabalho: number[] | null
  limite: number
  pesos: Pesos
}

async function carregarVagas(segunda: string): Promise<VagasBanco> {
  const b = banco()
  const sabado = somarDias(segunda, 5)
  const [vans, atendimentos, escala, feriados, empresa, capacidade] = await Promise.all([
    b.from('van').select('id, nome, limite_pets').eq('ativa', true).order('nome'),
    buscarTudo((de, ate) =>
      b.from('atendimento')
        .select(`data, van_id, situacao, motivo_cancelamento, cancelado_no_dia,
          itens:atendimento_item!atendimento_item_atendimento_id_fkey(pet_id, servico_id, feito, servico!atendimento_item_servico_id_fkey(nome))`)
        .gte('data', segunda).lte('data', sabado).order('id').range(de, ate),
    ),
    b.from('escala').select('data, van_id').gte('data', segunda).lte('data', sabado),
    b.from('feriado').select('data, nome, abrangencia, meio_expediente, trabalha').gte('data', segunda).lte('data', sabado),
    b.from('empresa').select('dias_trabalho').limit(1).maybeSingle(),
    carregarCapacidade(),
  ])
  return {
    vans: ok(vans), atendimentos: ok(atendimentos) as unknown as AtendimentoVagas[], escala: ok(escala), feriados: ok(feriados),
    diasTrabalho: ok<{ dias_trabalho: number[] | null } | null>(empresa)?.dias_trabalho ?? null, ...capacidade,
  }
}

export type ParaEncaixar = { pedidos: number; mensais: number; voltam: number }

async function carregarParaEncaixar(segunda: string, hoje: string): Promise<ParaEncaixar> {
  const b = banco()
  const [p, m, v] = await Promise.all([
    b.from('pedido_encaixe').select('id', { count: 'exact', head: true }).eq('situacao', 'aberto'),
    b.rpc('mensais_a_encaixar'),
    b.from('viagem_cliente').select('id', { count: 'exact', head: true }).gte('volta', hoje > segunda ? hoje : segunda).lte('volta', somarDias(segunda, 5)),
  ])
  if (p.error) throw new Error(mensagemErro(p.error))
  if (v.error) throw new Error(mensagemErro(v.error))
  return { pedidos: p.count ?? 0, mensais: contarMensaisDoMes(ok(m)), voltam: v.count ?? 0 }
}

export type PainelSemana = { vagas: VagasBanco | null; encaixar: ParaEncaixar | null; metas: MetaMes[] | null; erros: string[] }

export async function carregarPainelSemana(segunda: string, hoje: string, financeiro: boolean): Promise<PainelSemana> {
  const meses = [...new Set([somarDias(segunda, -7), somarDias(segunda, -1), segunda, somarDias(segunda, 6)].map(inicioMes))]
  const [v, e, m] = await Promise.allSettled([
    carregarVagas(segunda), carregarParaEncaixar(segunda, hoje),
    financeiro ? Promise.all(meses.map((x) => carregarMeta(x))) : Promise.resolve(null),
  ])
  return { vagas: valor(v), encaixar: valor(e), metas: valor(m), erros: falhas([v, e, m]) }
}

// ---------------------------------------------------------------- Mês

/** `retirada`: o que foi dos sócios no mês (null = não carregou). Igual à linha "Retirada do sócio" de Entradas e saídas. */
export type PainelMes = { mes: PainelMesBanco | null; meta: MetaMes | null; retirada: number | null; erros: string[] }

/** Só a parte dos sócios (retirada_mes.valor já vem sem as contas da empresa, prestadores e suprimentos do mesmo Pix). */
async function carregarRetiradaMes(mes: string): Promise<number> {
  const r = await banco().from('retirada_mes').select('valor').eq('mes', mes).maybeSingle()
  if (r.error) throw new Error(mensagemErro(r.error))
  return Number(r.data?.valor ?? 0)
}

export async function carregarPainelMes(hoje: string, financeiro: boolean): Promise<PainelMes> {
  const [p, m, r] = await Promise.allSettled([
    banco().rpc('painel_mes').then((r) => ok<PainelMesBanco>(r)),
    financeiro ? carregarMeta(inicioMes(hoje)) : Promise.resolve(null),
    financeiro ? carregarRetiradaMes(inicioMes(hoje)) : Promise.resolve(null),
  ])
  return { mes: valor(p), meta: valor(m), retirada: valor(r), erros: falhas([p, m, r]) }
}
