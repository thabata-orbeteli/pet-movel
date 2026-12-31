import { mensagemErro } from '../lib/erros'
import { supabase } from '../lib/supabase'

/** Despesas já conhecidas de um mês depois do giro */
export type MesSeguinte = { mes: string; boleto: number; cartao: number }

/** O que falta um sócio receber no fim do mês (a conta de Sócios): saldo de antes + direito + extra − contas dele − o que pegou */
export type SocioGiro = {
  socio_id: string; nome: string; saldo_anterior: number; direito: number; extra: number; contas: number; pegou: number
  /** negativo = pegou a mais (no giro conta zero) */
  falta: number
  /** a parte dele no resultado do mês acima da retirada: vira a extra quando pega o resultado todo */
  passa: number
}

export interface FotoGiro {
  mes: string
  /** digitado pelo Carlos no fechamento; nulo = ainda não digitado */
  saldo_conta: number | null
  /** dinheiro nos caixas das vans no último dia */
  caixa_vans: number
  /** dinheiro para prestadores sem NF que ainda está com o sócio (Tata 30/12) */
  dinheiro_socio?: number
  /** as duas partes dele, sem somar (Tata 30/12) */
  dinheiro_socio_prestadores?: number
  dinheiro_socio_caixa?: number
  a_receber: number
  clientes_devendo: number
  atendimentos_sem_fatura: number
  /** contas e cartao: vencidas até o fim do mês sem pagar; *_seguintes: despesas dos meses seguintes (Tata 30/12) */
  a_pagar: { contas: number; cartao: number; boleto_seguintes?: number; cartao_seguintes?: number; meses_seguintes?: MesSeguinte[]; prestadores: number; multas: number; credito_clientes: number; reservas: number; total: number }
  /** falta cada sócio receber; já somado no total do a pagar (Tata 31/12) */
  socios?: SocioGiro[]
  /** do a receber, o que os clientes de parceiro pagam direto para o sócio; também no total do a pagar */
  parceiro_socio?: number
  /** nulo enquanto não há saldo digitado */
  giro: number | null
  /** com o extrato do banco importado até o dia, o saldo vem dele (U31): data = último lançamento usado */
  saldo_extrato?: { saldo: number; data: string } | null
}

export interface GiroEmpresa {
  mes: string
  mes_terminou: boolean
  atual: FotoGiro
  anterior: FotoGiro
  /** giro do mês − giro do anterior; nulo se faltar o saldo de um dos dois */
  variacao: number | null
}

function banco() {
  if (!supabase) throw new Error('O sistema ainda não está ligado ao banco.')
  return supabase
}

/** Giro da empresa (U30): foto do fim do mês e do mês anterior. */
export async function carregarGiro(mes: string): Promise<GiroEmpresa> {
  const { data, error } = await banco().rpc('giro_empresa', { p_mes: mes })
  if (error) throw new Error(mensagemErro(error))
  return data as GiroEmpresa
}

/** Saldo da conta no último dia do mês; nulo apaga. */
export async function definirSaldoConta(mes: string, saldo: number | null): Promise<GiroEmpresa> {
  const { data, error } = await banco().rpc('definir_saldo_conta', { p_mes: mes, p_saldo: saldo })
  if (error) throw new Error(mensagemErro(error))
  return data as GiroEmpresa
}

export interface GiroNoDia extends Omit<FotoGiro, 'mes' | 'atendimentos_sem_fatura'> {
  data: string
  /** serviços finalizados no mês do dia sem preço (entram como 0) */
  servicos_sem_preco: number
}

/** Giro num dia escolhido (ex.: dia da venda); o saldo da conta é digitado na hora e não fica gravado. */
export async function carregarGiroNoDia(data: string, saldo: number | null): Promise<GiroNoDia> {
  const { data: r, error } = await banco().rpc('giro_no_dia', { p_data: data, p_saldo: saldo })
  if (error) throw new Error(mensagemErro(error))
  return r as GiroNoDia
}

export interface MesGiro extends FotoGiro {
  mes_terminou: boolean
  /** giro do mês − giro do anterior; nulo se faltar o saldo de um dos dois */
  variacao: number | null
}

/** Histórico do giro: uma foto por mês, de `de` até `ate` (no máximo 60 meses), do mais antigo ao mais novo. */
export async function carregarHistoricoGiro(de: string, ate: string): Promise<MesGiro[]> {
  const { data, error } = await banco().rpc('giro_historico', { p_de: de, p_ate: ate })
  if (error) throw new Error(mensagemErro(error))
  return data as MesGiro[]
}
