import type { Divisao, EnvioLancamento, LinhaVan, TipoLancamento } from '../lib/despesas'
import type { Acerto, SocioAcerto } from '../lib/acerto'
import { mensagemErro } from '../lib/erros'
import { somarMeses } from '../lib/fechamento'
import { supabase } from '../lib/supabase'
import { listarSociosAcerto } from './acerto'
import { listarFornecedores, type Fornecedor } from './contasPagar'

function banco() {
  if (!supabase) throw new Error('O sistema ainda não está ligado ao banco.')
  return supabase
}
function ok<T>(r: { data: T | null; error: { code?: string; message?: string } | null }): T {
  if (r.error) throw new Error(mensagemErro(r.error))
  return r.data as T
}

export type VanDespesa = { id: string; nome: string; ativa: boolean }
export type CategoriaDespesa = { id: string; nome: string; codigo: string | null; uso: string; ativa: boolean }
export type Lancamento = {
  id: string
  data: string
  tipo: TipoLancamento
  categoria_id: string | null
  descricao: string | null
  valor: number
  divisao: Divisao
  parcela_numero: number | null
  parcela_total: number | null
  vencimento: string | null
  pago_em: string | null
  fornecedor_id?: string | null
  forma_pagamento?: string | null
  nf?: string | null
  conta_fixa_id?: string | null
  /** compra da fatura do cartão: edita com editar_compra_cartao (Thábata 20/12) */
  fatura_cartao_id?: string | null
  /** acerto com o sócio (Tata 30/12) */
  acerto?: Acerto | null
  acerto_socio_id?: string | null
  /** Pix feito a um prestador para pagar esta conta: soma na nota fiscal dele (Tata 02/01) */
  prestador_nota_id?: string | null
  rateio: LinhaVan[]
}
export type GastoCaixa = {
  id: string; data: string; van_id: string; categoria_id: string | null; descricao: string | null; valor: number
  /** número da nota (o Carlos completa depois) */
  nf?: string | null
}
export type PrestadorNota = { id: string; nome: string; ativo: boolean; emite_nf: boolean }
export type DespesasDoMes = {
  vans: VanDespesa[]
  categorias: CategoriaDespesa[]
  lancamentos: Lancamento[]
  gastosCaixa: GastoCaixa[]
  fornecedores: Fornecedor[]
  socios?: SocioAcerto[]
  /** para "Pix para qual prestador?" e a etiqueta da linha */
  prestadores?: PrestadorNota[]
  fechado: boolean
}

/** Lançamentos (despesas e receitas avulsas) do mês de referência, com o rateio, e os gastos do caixa das vans. Só o admin. */
export async function carregarDespesas(mes: string): Promise<DespesasDoMes> {
  const b = banco()
  const fim = somarMeses(mes, 1)
  const [vn, ct, lc, mf, cx, fornecedores, socios, pr] = await Promise.all([
    b.from('van').select('id, nome, ativa').order('nome'),
    b.from('categoria_gasto').select('id, nome:rotulo, codigo, uso, ativa').order('rotulo'),
    b.from('lancamento_financeiro')
      .select('id, data, tipo, categoria_id, descricao, valor, divisao, parcela_numero, parcela_total, vencimento, pago_em, fornecedor_id, forma_pagamento, nf, conta_fixa_id, fatura_cartao_id, acerto, acerto_socio_id, prestador_nota_id')
      .eq('mes', mes).is('apagado_em', null).order('data').order('created_at'),
    b.from('mes_financeiro').select('situacao').eq('mes', mes).maybeSingle(),
    b.from('caixa_van').select('id, van_id, data').gte('data', mes).lt('data', fim),
    listarFornecedores(),
    listarSociosAcerto(),
    b.from('prestador').select('id, nome, ativo, emite_nf').order('nome'),
  ])
  const lancs = ok(lc) as Omit<Lancamento, 'rateio'>[]
  const caixas = ok(cx) as { id: string; van_id: string; data: string }[]
  const [rt, mv] = await Promise.all([
    lancs.length
      ? b.from('lancamento_rateio').select('lancamento_id, van_id, valor').in('lancamento_id', lancs.map((l) => l.id))
      : Promise.resolve({ data: [], error: null }),
    caixas.length
      ? b.from('movimento_caixa').select('id, caixa_van_id, valor, categoria_gasto_id, descricao, nf')
          .eq('tipo', 'gasto').in('caixa_van_id', caixas.map((c) => c.id))
      : Promise.resolve({ data: [], error: null }),
  ])
  const rateios = ok(rt) as { lancamento_id: string; van_id: string; valor: number }[]
  const porCaixa = new Map(caixas.map((c) => [c.id, c]))
  const gastosCaixa = (ok(mv) as { id: string; caixa_van_id: string; valor: number; categoria_gasto_id: string | null; descricao: string | null; nf: string | null }[])
    .map((m) => {
      const c = porCaixa.get(m.caixa_van_id)!
      return { id: m.id, data: c.data, van_id: c.van_id, categoria_id: m.categoria_gasto_id, descricao: m.descricao, valor: Number(m.valor), nf: m.nf ?? null }
    })
    .sort((a, b) => a.data.localeCompare(b.data))
  return {
    vans: ok(vn) as VanDespesa[],
    categorias: ok(ct) as CategoriaDespesa[],
    lancamentos: lancs.map((l) => ({
      ...l, valor: Number(l.valor),
      rateio: rateios.filter((r) => r.lancamento_id === l.id).map((r) => ({ van_id: r.van_id, valor: Number(r.valor) })),
    })),
    gastosCaixa,
    fornecedores,
    socios,
    prestadores: ok(pr) as PrestadorNota[],
    fechado: (ok(mf) as { situacao: string } | null)?.situacao === 'fechado',
  }
}

/** Lança (id nulo) ou edita um lançamento (id; edita só esta parcela, então p_parcelas tem de ser 1). */
export async function salvarLancamento(e: EnvioLancamento, id: string | null = null): Promise<string> {
  return ok(await banco().rpc('salvar_lancamento', { p_id: id, ...e })) as string
}

/** Apaga com motivo; `seguintes` apaga também as parcelas seguintes (de mês aberto). Devolve quantas apagou. */
export async function apagarLancamento(id: string, motivo: string, seguintes: boolean): Promise<number> {
  return ok(await banco().rpc('apagar_lancamento', { p_id: id, p_motivo: motivo, p_seguintes: seguintes })) as number
}

/** Prestador que recebeu o Pix desta conta (soma na nota dele); nulo tira. */
export async function definirPrestadorNota(id: string, prestador: string | null): Promise<void> {
  ok(await banco().rpc('definir_prestador_nota', { p_lancamento: id, p_prestador: prestador }))
}

export async function definirFaturamentoReferencia(mes: string, van: string, valor: number): Promise<void> {
  ok(await banco().rpc('definir_faturamento_referencia', { p_mes: mes, p_van: van, p_valor: valor }))
}
