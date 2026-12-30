import { rotuloAcerto, type Acerto, type SocioAcerto } from './acerto'
import { lerParcela } from './faturaCartao'
import { formatarReais } from './formatos'
import type { Aba } from './planilha'

export type Divisao = 'todas' | 'uma' | 'duas' | 'por_van'
export type TipoLancamento = 'despesa' | 'receita'

export const ROTULO_DIVISAO: Record<Divisao, string> = {
  todas: 'Todas as vans igualmente',
  uma: 'Uma van',
  duas: 'Duas vans igualmente',
  por_van: 'Valor por van',
}

export type FormLancamento = {
  tipo: TipoLancamento
  data: string
  categoria: string | null
  descricao: string
  valor: number | null
  divisao: Divisao
  /** vans escolhidas em "uma" (1) e "duas" (2) */
  vans: (string | null)[]
  /** valor de cada van em "valor por van" */
  valoresPorVan: Record<string, number | null>
  parcelas: number
}

/** O que `salvar_lancamento` recebe */
export type EnvioLancamento = {
  p_data: string
  p_mes: string
  p_categoria: string | null
  p_descricao: string | null
  p_valor: number
  p_divisao: Divisao
  p_vans: string[] | null
  p_valores: number[] | null
  p_tipo: TipoLancamento
  p_parcelas: number
}

const centavos = (v: number) => Math.round(v * 100)

/** Confere o formulário e monta a chamada; ou devolve o erro em português. */
export function montarEnvio(f: FormLancamento, mes: string): EnvioLancamento | { erro: string } {
  if (!f.data) return { erro: 'Diga a data' }
  if (f.tipo === 'despesa' && !f.categoria) return { erro: 'Escolha a categoria' }
  if (f.valor == null || Number.isNaN(f.valor) || f.valor <= 0) return { erro: 'Diga o valor' }
  if (!Number.isInteger(f.parcelas) || f.parcelas < 1 || f.parcelas > 24) return { erro: 'Parcelas: de 1 a 24' }
  let vans: string[] | null = null
  let valores: number[] | null = null
  if (f.divisao === 'uma' || f.divisao === 'duas') {
    const n = f.divisao === 'uma' ? 1 : 2
    const escolhidas = f.vans.slice(0, n).filter((v): v is string => !!v)
    if (escolhidas.length !== n) return { erro: n === 1 ? 'Escolha a van' : 'Escolha as duas vans' }
    if (new Set(escolhidas).size !== n) return { erro: 'Escolha duas vans diferentes' }
    vans = escolhidas
  } else if (f.divisao === 'por_van') {
    const linhas = Object.entries(f.valoresPorVan).filter(([, v]) => v != null && v > 0) as [string, number][]
    if (linhas.length === 0) return { erro: 'Diga o valor de cada van' }
    const soma = linhas.reduce((s, [, v]) => s + centavos(v), 0)
    if (soma !== centavos(f.valor)) {
      return { erro: `Os valores por van somam ${formatarReais(soma / 100)}, diferente do total ${formatarReais(f.valor)}` }
    }
    vans = linhas.map(([id]) => id)
    valores = linhas.map(([, v]) => v)
  }
  return {
    p_data: f.data, p_mes: mes, p_categoria: f.categoria, p_descricao: f.descricao.trim() || null, p_valor: f.valor,
    p_divisao: f.divisao, p_vans: vans, p_valores: valores, p_tipo: f.tipo, p_parcelas: f.parcelas,
  }
}

/** "2/4" para parcela; vazio para lançamento único */
export function rotuloParcela(numero: number | null, total: number | null): string {
  return numero && total ? `${numero}/${total}` : ''
}

/**
 * Parcela do lançamento (Thábata 19/12): a do próprio lançamento; na compra do cartão, que não guarda a parcela,
 * a que está na descrição da fatura ("SBC DISTRIBUIDORA 10 DE 10" → "10/10"). Vale para as faturas já importadas e
 * para as próximas, sem mexer nos dados.
 */
export function parcelaDoLancamento(l: { parcela_numero: number | null; parcela_total: number | null;
  fatura_cartao_id?: string | null; descricao: string | null }): string {
  const propria = rotuloParcela(l.parcela_numero, l.parcela_total)
  if (propria || !l.fatura_cartao_id || !l.descricao) return propria
  const p = lerParcela(l.descricao)
  return p ? rotuloParcela(p.numero, p.total) : ''
}

export type LinhaVan = { van_id: string; valor: number }

/** Soma por van (em centavos, sem erro de arredondamento) */
export function somarPorVan(linhas: LinhaVan[]): Record<string, number> {
  const c: Record<string, number> = {}
  for (const l of linhas) c[l.van_id] = (c[l.van_id] ?? 0) + centavos(l.valor)
  return Object.fromEntries(Object.entries(c).map(([k, v]) => [k, v / 100]))
}

export const PEDE_REFERENCIA = 'Digite o faturamento de referência de cada van'

/** Abas da planilha de despesas do mês (T78): lançamentos com o valor de cada van e os gastos do caixa. */
export function abasDespesas(d: {
  vans: { id: string; nome: string }[]
  categorias: { id: string; nome: string }[]
  lancamentos: { data: string; tipo: string; categoria_id: string | null; descricao: string | null; valor: number;
    parcela_numero: number | null; parcela_total: number | null; fatura_cartao_id?: string | null; acerto?: Acerto | null; acerto_socio_id?: string | null; rateio: { van_id: string; valor: number }[] }[]
  socios?: SocioAcerto[]
  gastosCaixa: { data: string; van_id: string; categoria_id: string | null; descricao: string | null; valor: number }[]
}): Aba[] {
  const cat = new Map(d.categorias.map((c) => [c.id, c.nome]))
  const van = new Map(d.vans.map((v) => [v.id, v.nome]))
  const socio = new Map((d.socios ?? []).map((s) => [s.id, s.nome]))
  // a conta do sócio (convênio) vai em aba própria: não soma com as despesas da empresa (Tata 30/12)
  const aba = (nome: string, lista: typeof d.lancamentos): Aba => ({
    nome,
    colunas: ['Data', 'Categoria', 'Descrição', 'Parcela', 'Valor', ...d.vans.map((v) => v.nome)],
    linhas: lista.map((l) => [
      l.data, cat.get(l.categoria_id ?? '') ?? '',
      [l.descricao, rotuloAcerto(l.acerto, socio.get(l.acerto_socio_id ?? ''))].filter(Boolean).join(' · '), parcelaDoLancamento(l), { reais: l.valor },
      ...d.vans.map((v) => { const r = l.rateio.find((x) => x.van_id === v.id); return r ? { reais: r.valor } : null }),
    ]),
  })
  const doSocio = d.lancamentos.filter((l) => l.acerto === 'do_socio')
  return [
    aba('Lançamentos', d.lancamentos.filter((l) => l.acerto !== 'do_socio')),
    ...(doSocio.length > 0 ? [aba('Contas do sócio', doSocio)] : []),
    {
      nome: 'Do caixa das vans',
      colunas: ['Data', 'Van', 'Categoria', 'Descrição', 'Valor'],
      linhas: d.gastosCaixa.map((g) => [g.data, van.get(g.van_id) ?? '', cat.get(g.categoria_id ?? '') ?? '', g.descricao ?? '', { reais: g.valor }]),
    },
  ]
}

/** Planilha de Financeiro › Outras receitas (Tata 23/12). */
export function abaReceitas(d: {
  vans: { id: string; nome: string }[]
  lancamentos: { data: string; descricao: string | null; nf?: string | null; valor: number; rateio: LinhaVan[] }[]
}): Aba {
  return {
    nome: 'Outras receitas',
    colunas: ['Data', 'Descrição', 'NF', 'Valor', ...d.vans.map((v) => v.nome)],
    linhas: d.lancamentos.map((l) => [
      l.data, l.descricao ?? '', l.nf ?? '', { reais: l.valor },
      ...d.vans.map((v) => { const r = l.rateio.find((x) => x.van_id === v.id); return r ? { reais: r.valor } : null }),
    ]),
  }
}

/**
 * Mês em que a despesa conta (Thábata 18/12): o do vencimento; paga antes, o do pagamento; sem vencimento, o do
 * "paga em" (vazio = a data do lançamento). O banco aplica a mesma regra (migration 20261218200000).
 */
export function mesDaDespesa(data: string, vencimento: string | null, pagoEm: string | null): string {
  const pago = pagoEm || (vencimento ? null : data)
  const menor = [pago, vencimento].filter((x): x is string => !!x).sort()[0] ?? data
  return `${menor.slice(0, 7)}-01`
}
