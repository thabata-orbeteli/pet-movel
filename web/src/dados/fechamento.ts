import { mensagemErro } from '../lib/erros'
import { somarMeses, type FaturaBanco } from '../lib/fechamento'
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

export type Pendente = { id: string; data: string; situacao: string; cliente: string; van: string }
export type Resumo = {
  mes: string
  fechado: boolean
  fechado_em: string | null
  faturas: number
  bloqueadas: number
  sem_preco: number
  pendentes: Pendente[]
}
export type DadosFechamento = {
  resumo: Resumo
  faturas: FaturaBanco[]
  /** cliente → atendimentos finalizados no mês */
  atendimentos: Record<string, number>
  /** gerar_faturas recusou (ex.: mês anterior sem faturas): a tela mostra e segue com o que existe */
  avisoGerar: string | null
  /** em aberto de cada fatura pela dívida acumulada (o banco calcula; R49) */
  emAberto: Record<string, number>
}

const resumo = async (mes: string) => ok(await banco().rpc('resumo_fechamento', { p_mes: mes })) as Resumo

/**
 * Mês aberto (e já começado): gera/atualiza as faturas antes do resumo. Mês fechado: só lê.
 * Totais e situações vêm das faturas; as pendências o banco calcula na hora.
 */
export async function carregarFechamento(mes: string, mesAtual: string): Promise<DadosFechamento> {
  const b = banco()
  let r = await resumo(mes)
  let avisoGerar: string | null = null
  if (!r.fechado && mes <= mesAtual) {
    const g = await b.rpc('gerar_faturas', { p_mes: mes })
    if (g.error) avisoGerar = mensagemErro(g.error)
    else r = await resumo(mes)
  }
  const [fs, at] = await Promise.all([
    buscarTudo((de, ate) => b.from('fatura')
      .select('id, cliente_id, total, saldo_anterior, situacao, bloqueada, sem_preco, enviada_em, reenviar, cliente!fatura_cliente_id_fkey(nome, forma_cobranca, contato!contato_cliente_id_fkey(nome, principal_paga)), pagamento!pagamento_fatura_id_fkey(valor, estornado_em)')
      .eq('mes', mes).order('id').range(de, ate)),
    buscarTudo((de, ate) => b.from('atendimento').select('cliente_id')
      .eq('situacao', 'finalizado').gte('data', mes).lt('data', somarMeses(mes, 1)).order('data').order('ordem').order('id').range(de, ate)),
  ])
  const atendimentos: Record<string, number> = {}
  for (const a of ok(at) as { cliente_id: string }[]) atendimentos[a.cliente_id] = (atendimentos[a.cliente_id] ?? 0) + 1
  const faturas = ok(fs) as unknown as FaturaBanco[]
  const emAberto = faturas.length
    ? ok(await b.rpc('em_aberto_faturas', { p_faturas: faturas.map((f) => f.id) })) as Record<string, number>
    : {}
  return { resumo: r, faturas, atendimentos, avisoGerar, emAberto }
}

export async function fecharMes(mes: string): Promise<void> {
  ok(await banco().rpc('fechar_mes', { p_mes: mes }))
}
export async function reabrirMes(mes: string, motivo: string): Promise<void> {
  ok(await banco().rpc('reabrir_mes', { p_mes: mes, p_motivo: motivo }))
}
