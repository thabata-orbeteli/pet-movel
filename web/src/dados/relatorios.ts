import type { RetiradaResumo } from '../lib/retirada'
import { mensagemErro } from '../lib/erros'
import { normalizarFeito, type FeitoNoMes } from '../lib/feitoNoMes'
import { normalizarForma, type FormaPrestador } from '../lib/formaPrestador'
import { supabase } from '../lib/supabase'

function banco() {
  if (!supabase) throw new Error('O sistema ainda não está ligado ao banco.')
  return supabase
}
function ok<T>(r: { data: T | null; error: { code?: string; message?: string } | null }): T {
  if (r.error) throw new Error(mensagemErro(r.error))
  return r.data as T
}

/** Números gerais de um mês (T74). `em_aberto` nulo = mês ainda sem faturas. */
export type NumerosMes = {
  mes: string
  faturamento: number
  visitas: number
  atendimentos: number
  pets_atendidos: number
  /** serviços feitos (um por pet, serviço e atendimento); a soma de "Serviços mais feitos" */
  servicos: number
  clientes_ativos: number
  media_por_cliente: number | null
  em_aberto: number | null
}
export type RelatorioGeral = { mes: string; atual: NumerosMes; anterior: NumerosMes }

export type Procedimento = {
  servico_id: string
  servico: string
  quantidade: number
  por_porte: { P: number; M: number; G: number; GG?: number }
  por_van: { van_id: string; van: string; quantidade: number }[]
}

type ClienteNome = { cliente_id: string; nome: string }
export type RelatorioClientes = {
  mes: string
  referencia: string
  novos: (ClienteNome & { primeiro: string })[]
  pararam: (ClienteNome & { ultimo: string; dias: number })[]
  frequencias: { semanal: number; quinzenal: number; mensal: number; avulso: number }
  /** Agrupado por complexo; sem complexo, uma linha por condomínio (condominio_id preenchido). */
  condominios: {
    chave: string
    condominio_id: string | null
    complexo: string | null
    nome: string
    clientes: number
    condominios: { condominio_id: string; nome: string; clientes: number }[]
  }[]
  maiores_faturas: (ClienteNome & { fatura_id: string; total: number })[]
  esperam_entregar: (ClienteNome & { minutos: number; n: number })[]
  esperam_buscar: (ClienteNome & { minutos: number; n: number })[]
}

export type LinhaResultado = {
  nome: string
  visitas: number
  atendimentos: number
  faturamento: number
  despesas_van: number
  prestadores: number
  margem: number
  receitas: number
  rateio: number
  das: number
  reservas: number
  resultado: number
}
export type ResultadoMes = {
  mes: string
  fechado: boolean
  vans: (LinhaResultado & { van_id: string; ativa: boolean })[]
  total: Omit<LinhaResultado, 'nome'>
}

export type LinhaPrestador = {
  prestador_id: string
  nome: string
  funcao: 'banhista' | 'tosador' | 'motorista'
  dias: number
  atendimentos: number
  pets: number
  pets_por_dia: number | null
  intervalo_min: number | null
  espera_entregar_min: number | null
  espera_buscar_min: number | null
  tempo_servico_min: number | null
  tempo_servico_n: number | null
  tosas: number
  recados: number
  problemas: number
}

/** Uma dupla no mês (Thábata 04/12): quem estava junto na escala da mesma van e dia. */
export type LinhaDupla = {
  motorista_id: string | null
  motorista: string | null
  profissionais: string[]
  profissional: string | null
  dias: number
  atendimentos: number
  pets: number
  pets_por_dia: number | null
  intervalo_min: number | null
  espera_entregar_min: number | null
  espera_buscar_min: number | null
  tempo_servico_min: number | null
  tempo_servico_n: number
  tosas: number
  recados: number
  problemas: number
  /** "Avisar o Carlos" nos atendimentos da van e dia */
  avisos: number
  faturamento: number
  faturamento_por_dia: number | null
}

/** Fluxo de caixa do mês (R56): dinheiro que entrou e saiu, separado do resultado (que segue pelo faturado). */
export type FluxoCaixa = {
  mes: string
  recebido: number
  receitas_avulsas: number
  despesas: number
  gastos_caixa: number
  /** depósito de parceiro para o sócio lançado à mão: entra aqui e sai na retirada (o automático entra pela baixa, em recebido) */
  parceiro_socio?: number
  /** primeiro mês do app: recebido por serviços do mês anterior, lançado à mão (só dinheiro) */
  recebido_antes?: number
  primeiro_mes?: boolean
  prestadores: number
  vales: number
  entradas: number
  saidas: number
  saldo: number
  retirada?: number
}

/** Uma pessoa na NF do mês (R87): semanas pagas com sábado no mês, valores congelados no pagamento. */
export type LinhaNf = {
  prestador_id: string
  nome: string
  funcao: 'motorista' | 'banhista' | 'tosador'
  forma_pagamento: 'diaria' | 'hora'
  /** diárias + horas */
  semana: number
  /** todas as comissões, com o G */
  comissoes: number
  extra: number
  /** parte de ganho das correções de semanas pagas (D-121): dentro do total */
  correcoes: number
  /** ajuste à mão do Carlos (com sinal): entra no total, como o extra (D-123) */
  ajuste: number
  /** reserva de férias usada (Thábata 30/12): entra no total; opcional até o banco publicar */
  ferias?: number
  /** vale pago neste mês que desconta numa semana de outro mês: soma (Tata 31/12); opcional até o banco publicar */
  vale_adiantado?: number
  /** vale pago em outro mês e descontado numa semana deste: desconta */
  vale_anterior?: number
  /** contas da empresa pagas por Pix a ele: soma (Tata 02/01); opcional até o banco publicar */
  contas?: number
  total: number
  semanas_pagas: string[]
}
export type NfMes = { mes: string; semanas: { semana: string; pagas: number }[]; pessoas: LinhaNf[] }

/** Uma multa do mês (U11), pela data da infração, com quem estava na escala da van naquele dia. */
export type LinhaMulta = {
  id: string
  /** data e hora da infração (ISO) */
  data_hora: string
  van_id: string
  van: string
  local: string | null
  descricao: string | null
  valor: number
  vencimento: string
  pago_em: string | null
  situacao: 'paga' | 'em_aberto' | 'vencida'
  /** nome(s) do motorista na escala, ou "ninguém na escala" */
  motorista: string
  /** os outros da escala (banhista/tosador), ou "ninguém na escala" */
  profissional: string
}

export type Relatorios = {
  /** retirada do sócio do mês (U27); a parte de cada van entra no Resultado do mês */
  retirada?: RetiradaResumo
  geral: RelatorioGeral
  procedimentos: Procedimento[]
  clientes: RelatorioClientes
  resultado: ResultadoMes
  prestadores: LinhaPrestador[]
  duplas: LinhaDupla[]
  multas: LinhaMulta[]
  fluxo: FluxoCaixa
}

/** Todos os relatórios de um mês (`mes` = 'AAAA-MM-01'). Só o admin (o banco recusa a van). */
export async function carregarRelatorios(mes: string): Promise<Relatorios> {
  const b = banco()
  const [g, p, c, r, pr, du, mu, fx, rt] = await Promise.all([
    b.rpc('relatorio_geral', { p_mes: mes }),
    b.rpc('relatorio_procedimentos', { p_mes: mes }),
    b.rpc('relatorio_clientes', { p_mes: mes }),
    b.rpc('resultado_mes', { p_mes: mes }),
    b.rpc('relatorio_prestadores', { p_mes: mes }),
    b.rpc('relatorio_duplas', { p_mes: mes }),
    b.rpc('relatorio_multas', { p_mes: mes }),
    b.rpc('fluxo_caixa', { p_mes: mes }),
    b.rpc('retirada_mes_resumo', { p_mes: mes }),
  ])
  return {
    geral: ok(g) as RelatorioGeral,
    procedimentos: ok(p) as Procedimento[],
    clientes: ok(c) as RelatorioClientes,
    resultado: ok(r) as ResultadoMes,
    prestadores: ok(pr) as LinhaPrestador[],
    duplas: ok(du) as LinhaDupla[],
    multas: ok(mu) as LinhaMulta[],
    fluxo: ok(fx) as FluxoCaixa,
    retirada: ok(rt) as RetiradaResumo,
  }
}

/** Recebido de antes do app, só no primeiro mês; nulo ou zero apaga. */
export async function definirRecebidoAntes(mes: string, valor: number | null): Promise<void> {
  ok(await banco().rpc('definir_recebido_antes', { p_mes: mes, p_valor: valor }))
}

/** Só o resultado de um mês (para comparar com o mês anterior). */
export async function carregarResultado(mes: string): Promise<ResultadoMes> {
  return ok(await banco().rpc('resultado_mes', { p_mes: mes })) as ResultadoMes
}

/** Nota Fiscal de cada prestador (R87): semanas pagas com sábado no mês + férias usadas. Fica no fim da tela Prestadores (U86). */
export async function carregarNfDoMes(mes: string): Promise<NfMes> {
  return ok(await banco().rpc('nf_do_mes', { p_mes: mes })) as NfMes
}

/** Pagamentos do mês para o contador (U28): tudo que foi pago no mês, pela data do pagamento. */
export type LinhaPagamento = {
  /** despesa/compra do cartão: id do lançamento; caixa: id do gasto; prestador e vale: vazio */
  id: string | null
  data: string
  origem: 'despesa' | 'cartao' | 'caixa' | 'prestador' | 'vale'
  fornecedor: string | null
  cnpj: string | null
  descricao: string | null
  categoria: string | null
  forma: string | null
  valor: number
  nf: string | null
  valor_nf: number | null
  sem_nf: boolean
  /** fornecedor marcado "não emite NF" (no lugar da NF sai o texto dele) */
  fornecedor_sem_nf?: boolean
  /** paga pela conta pessoal do sócio (Tata 30/12): "Carlos · dentro da retirada de 02/12" */
  pago_por_socio?: string | null
  valor_socio?: number
}
export type PagamentosContador = { mes: string; linhas: LinhaPagamento[]; total: number; total_socio?: number }

/** Mais listas de clientes do mês (Thábata 20/12): atendidos, voltaram depois de parar e cancelados. */
export type MetricasClientes = {
  mes: string
  atendidos: { cliente_id: string; nome: string; n: number }[]
  voltaram: { cliente_id: string; nome: string; voltou: string; anterior: string; dias: number }[]
  cancelados: { cliente_id: string; nome: string; n: number; motivos: string[] }[]
}
export async function carregarMetricasClientes(mes: string): Promise<MetricasClientes> {
  return ok(await banco().rpc('relatorio_clientes_metricas', { p_mes: mes })) as MetricasClientes
}

/** Quem está vindo menos ou mais que o próprio costume (média dos 3 meses anteriores; Thábata 23/12). */
export type ClienteRitmo = { cliente_id: string; nome: string; n: number; media: number }
export type RitmoClientes = {
  mes: string
  /** mês ainda aberto: `n` já soma o que está marcado até o fim dele */
  atual: boolean
  /** primeiro mês com histórico suficiente para comparar (null = nada finalizado ainda) */
  pronto_em: string | null
  menos: ClienteRitmo[]
  mais: ClienteRitmo[]
}
export async function carregarRitmoClientes(mes: string): Promise<RitmoClientes> {
  return ok(await banco().rpc('relatorio_clientes_ritmo', { p_mes: mes })) as RitmoClientes
}

export async function carregarPagamentosContador(mes: string): Promise<PagamentosContador> {
  return ok(await banco().rpc('pagamentos_contador', { p_mes: mes })) as PagamentosContador
}

/** Notas fiscais do mês (U35): competência; uma nota por cliente com "Emitir NF" e a nota sem tomador com o restante. */
export type NotaCliente = {
  cliente_id: string
  nome: string
  /** Só dígitos; null = sem CPF/CNPJ (aviso) */
  documento: string | null
  tipo: 'PF' | 'PJ' | null
  sem_cpf: boolean
  valor: number
}
export type NotasFiscaisMes = { mes: string; total: number; notas: NotaCliente[]; sem_tomador: number
  /** clientes do parceiro que cobra e recebe por fora (Adriano): não entram no total (Tata 30/12) */
  fora?: { parceiro: string; clientes: number; valor: number }[]
}

export async function carregarNotasFiscais(mes: string): Promise<NotasFiscaisMes> {
  return ok(await banco().rpc('notas_fiscais_mes', { p_mes: mes })) as NotasFiscaisMes
}

/** Quanto cada prestador fez no mês, semana a semana (Thábata 19/12/2026). Só admin. */
export async function carregarFeitoNoMes(mes: string): Promise<FeitoNoMes> {
  return normalizarFeito(ok(await banco().rpc('relatorio_prestadores_mes', { p_mes: mes })) as FeitoNoMes)
}

/** Quem foi pago em dinheiro e quem foi por Pix no mês (Tata 30/12). Só admin. */
export async function carregarFormaPrestadores(mes: string): Promise<FormaPrestador[]> {
  return (ok(await banco().rpc('relatorio_forma_prestadores', { p_mes: mes })) as FormaPrestador[]).map(normalizarForma)
}

/** Faturamento por cliente (Tata 21/12): o que cada cliente gastou no mês e se já pagou, do maior para o menor. */
export type SituacaoCliente = 'pago' | 'parte' | 'aberto' | 'sem_fatura'
export type FaturamentoCliente = {
  cliente_id: string
  fatura_id: string | null
  atendimentos: number
  /** serviços finalizados no mês, sem ajustes da fatura */
  valor: number
  sem_preco: number
  /** falta pagar, com meses anteriores; nulo sem fatura */
  em_aberto: number | null
  /** pagamento recebido na van que ainda não foi confirmado */
  a_conferir: boolean
  situacao: SituacaoCliente
  cliente: {
    nome: string; torre: string | null; apto: string | null; rua: string | null; numero: string | null
    bairro: string | null; cidade: string | null; empresa_nome: string | null
    condominio: { nome: string; bairro: string | null; cidade: string | null } | null
  }
}
export type FaturamentoClientes = { mes: string; clientes: FaturamentoCliente[] }

export async function carregarFaturamentoClientes(mes: string): Promise<FaturamentoClientes> {
  return ok(await banco().rpc('relatorio_faturamento_clientes', { p_mes: mes })) as FaturamentoClientes
}
