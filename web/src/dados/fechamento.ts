import { mensagemErro } from '../lib/erros'
import { motivoSaldo, rotuloMes, somarMeses, type FaturaBanco, type SaldoLancado } from '../lib/fechamento'
import { buscarTudo } from '../lib/paginar'
import { supabase } from '../lib/supabase'

function banco() {
  if (!supabase) throw new Error('O sistema ainda não está ligado ao banco.')
  return supabase
}
function ok<T>(r: { data: T | null; error: { code?: string; message?: string } | null }): T {
  if (r.error) throw new Error(mensagemErro(r.error))
  return r.data as T
}

/** previsto: pelo preço vigente na data (R79); previsto_sem_preco: serviços sem preço cadastrado */
export type Pendente = { id: string; data: string; situacao: string; cliente: string; van: string; previsto?: number; previsto_sem_preco?: number }
export type Resumo = {
  mes: string
  fechado: boolean
  fechado_em: string | null
  faturas: number
  bloqueadas: number
  sem_preco: number
  pendentes: Pendente[]
  /** soma do previsto das pendências (R79) */
  previsto_pendentes?: number
}
export type DadosFechamento = {
  /** não tem mais expediente no mês (ou ele já passou) */
  terminou?: boolean
  resumo: Resumo
  faturas: FaturaBanco[]
  /** cliente → atendimentos finalizados no mês */
  atendimentos: Record<string, number>
  /** gerar_faturas recusou (ex.: mês anterior sem faturas): a tela mostra e segue com o que existe */
  avisoGerar: string | null
  /** mês (AAAA-MM-01) que o aviso manda gerar antes, para o link; nulo se o aviso não diz */
  avisoGerarMes: string | null
  /** em aberto de cada fatura pela dívida acumulada (o banco calcula; R49) */
  emAberto: Record<string, number>
  /** saldos deste mês lançados na ficha do cliente e cobrados na fatura de outro mês (U110) */
  saldosLancados: SaldoLancado[]
}

/** "Saldo de novembro de 2026" lançado na ficha entra na fatura do mês em que foi lançado: aqui, um por fatura. */
async function carregarSaldosLancados(mes: string): Promise<SaldoLancado[]> {
  const b = banco()
  type L = { valor: number; fatura: { id: string; mes: string; cliente: { nome: string } | null } | null }
  const r = await buscarTudo((de, ate) => b.from('fatura_ajuste')
    .select('id, valor, fatura!fatura_ajuste_fatura_id_fkey(id, mes, cliente!fatura_cliente_id_fkey(nome))')
    .eq('motivo', motivoSaldo(rotuloMes(mes))).order('id').range(de, ate))
  const porFatura = new Map<string, SaldoLancado>()
  for (const a of ok(r) as unknown as L[]) {
    if (!a.fatura || a.fatura.mes === mes) continue
    const x = porFatura.get(a.fatura.id)
      ?? { faturaId: a.fatura.id, mesFatura: a.fatura.mes, cliente: a.fatura.cliente?.nome ?? '', valor: 0, emAberto: 0 }
    x.valor = Math.round((x.valor + Number(a.valor)) * 100) / 100
    porFatura.set(a.fatura.id, x)
  }
  // lançado errado e desfeito com o valor contrário: soma zero, não aparece
  const saldos = [...porFatura.values()].filter((x) => x.valor !== 0)
  if (!saldos.length) return []
  const aberto = ok(await b.rpc('em_aberto_faturas', { p_faturas: saldos.map((x) => x.faturaId) })) as Record<string, number>
  return saldos.map((x) => ({ ...x, emAberto: Number(aberto[x.faturaId] ?? 0) }))
    .sort((a, c) => a.cliente.localeCompare(c.cliente, 'pt-BR'))
}

const resumo = async (mes: string) => ok(await banco().rpc('resumo_fechamento', { p_mes: mes })) as Resumo

/** "Gere antes as faturas de 11/2026" → '2026-11-01' */
export function mesQueFalta(mensagem: string | undefined): string | null {
  const m = /Gere antes as faturas de (\d{2})\/(\d{4})/.exec(mensagem ?? '')
  return m ? `${m[2]}-${m[1]}-01` : null
}

/**
 * Gera as faturas do mês; se o banco pedir um mês anterior primeiro, gera esse e tenta de novo, do mais
 * antigo ao pedido (R52). Devolve o aviso que sobrar (e o mês dele) ou nulo.
 */
async function gerarComAnteriores(mes: string): Promise<{ aviso: string; mes: string | null } | null> {
  const b = banco()
  const gerados = new Set<string>()
  for (;;) {
    const g = await b.rpc('gerar_faturas', { p_mes: mes })
    if (!g.error) return null
    const falta = mesQueFalta(g.error.message)
    // só meses anteriores, cada um uma vez (o banco sempre aponta o mais antigo que falta)
    if (!falta || falta >= mes || gerados.has(falta)) return { aviso: mensagemErro(g.error), mes: falta }
    gerados.add(falta)
    const antes = await b.rpc('gerar_faturas', { p_mes: falta })
    if (antes.error) return { aviso: mensagemErro(antes.error), mes: mesQueFalta(antes.error.message) ?? falta }
  }
}

/**
 * Deixa as faturas do mês em dia para um relatório: mês aberto (e já começado) gera/atualiza, mês fechado não mexe.
 * Devolve o aviso quando o banco recusa gerar (ou nulo).
 */
export async function atualizarFaturas(mes: string, mesAtual: string): Promise<string | null> {
  if (mes > mesAtual || (await resumo(mes)).fechado) return null
  return (await gerarComAnteriores(mes))?.aviso ?? null
}

/**
 * Mês aberto (e já começado): gera/atualiza as faturas antes do resumo. Mês fechado: só lê.
 * Totais e situações vêm das faturas; as pendências o banco calcula na hora.
 */
export async function carregarFechamento(mes: string, mesAtual: string): Promise<DadosFechamento> {
  const b = banco()
  let r = await resumo(mes)
  let avisoGerar: string | null = null
  let avisoGerarMes: string | null = null
  if (!r.fechado && mes <= mesAtual) {
    const g = await gerarComAnteriores(mes)
    if (g) { avisoGerar = g.aviso; avisoGerarMes = g.mes }
    else r = await resumo(mes)
  }
  const [fs, at, saldosLancados, terminou] = await Promise.all([
    buscarTudo((de, ate) => b.from('fatura')
      .select('id, cliente_id, total, saldo_anterior, situacao, bloqueada, sem_preco, enviada_em, reenviar, cliente!fatura_cliente_id_fkey(nome, torre, apto, bairro, rua, numero, condominio!cliente_condominio_id_fkey(nome), contato!contato_cliente_id_fkey(nome, principal_paga)), pagamento!pagamento_fatura_id_fkey(valor, estornado_em), ajustes:fatura_ajuste!fatura_ajuste_fatura_id_fkey(motivo, valor)')
      .eq('mes', mes).order('id').range(de, ate)),
    buscarTudo((de, ate) => b.from('atendimento').select('cliente_id')
      .eq('situacao', 'finalizado').gte('data', mes).lt('data', somarMeses(mes, 1)).order('data').order('ordem').order('id').range(de, ate)),
    carregarSaldosLancados(mes),
    // sem mais expediente no mês, ele já terminou (Tata 30/12); se a consulta falhar, vale o calendário
    b.rpc('mes_terminou', { p_mes: mes }).then((x) => (x.error ? undefined : (x.data as boolean))),
  ])
  const atendimentos: Record<string, number> = {}
  for (const a of ok(at) as { cliente_id: string }[]) atendimentos[a.cliente_id] = (atendimentos[a.cliente_id] ?? 0) + 1
  const faturas = ok(fs) as unknown as FaturaBanco[]
  const emAberto = faturas.length
    ? ok(await b.rpc('em_aberto_faturas', { p_faturas: faturas.map((f) => f.id) })) as Record<string, number>
    : {}
  return { resumo: r, faturas, atendimentos, avisoGerar, avisoGerarMes, emAberto, saldosLancados, terminou }
}

export async function fecharMes(mes: string): Promise<void> {
  ok(await banco().rpc('fechar_mes', { p_mes: mes }))
}
export async function reabrirMes(mes: string, motivo: string): Promise<void> {
  ok(await banco().rpc('reabrir_mes', { p_mes: mes, p_motivo: motivo }))
}
