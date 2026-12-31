import { mensagemErro } from '../lib/erros'
import type { DestinoSaque, LinhaExtrato, LinhaLida, TipoLinha, Vinculo } from '../lib/extratoBanco'
import { supabase } from '../lib/supabase'

function banco() {
  if (!supabase) throw new Error('O sistema ainda não está ligado ao banco.')
  return supabase
}
function ok<T>(r: { data: T | null; error: { code?: string; message?: string } | null }): T {
  if (r.error) throw new Error(mensagemErro(r.error))
  return r.data as T
}

export type ItemSistema = Vinculo & { pago: boolean; no_mes: boolean }
export type ExtratoMes = {
  mes: string
  linhas: LinhaExtrato[]
  /** lançado no sistema (perto do mês) e ainda sem linha do banco */
  sem_ligacao: ItemSistema[]
  resumo: { entradas: number; saidas: number; clientes: number; dinheiro_vans: number; pendentes: number }
}
export type MesExtrato = { mes: string; linhas: number; pendentes: number }

const num = (x: unknown) => (x == null ? null : Number(x))

export async function extratoMes(mes: string, conta: string | null): Promise<ExtratoMes> {
  const r = ok<ExtratoMes>(await banco().rpc('extrato_mes', { p_mes: mes, p_conta: conta }))
  return {
    ...r,
    linhas: r.linhas.map((l) => ({
      ...l, valor: Number(l.valor), saldo: num(l.saldo),
      vinculos: l.vinculos.map((v) => ({ ...v, valor: Number(v.valor) })),
      destinos: (l.destinos ?? []).map((d) => ({ ...d, valor: Number(d.valor) })),
      retirada: l.retirada && { ...l.retirada, valor: Number(l.retirada.valor), dele: Number(l.retirada.dele),
        partes: l.retirada.partes.map((p) => ({ ...p, valor: Number(p.valor) })) },
    })),
    sem_ligacao: r.sem_ligacao.map((i) => ({ ...i, valor: Number(i.valor) })),
    resumo: {
      entradas: Number(r.resumo.entradas), saidas: Number(r.resumo.saidas), clientes: Number(r.resumo.clientes),
      dinheiro_vans: Number(r.resumo.dinheiro_vans), pendentes: Number(r.resumo.pendentes),
    },
  }
}

export async function extratoMeses(ano: number, conta: string | null): Promise<MesExtrato[]> {
  return ok<MesExtrato[]>(await banco().rpc('extrato_meses', { p_ano: ano, p_conta: conta }))
}

export async function importarExtrato(linhas: LinhaLida[], conta: string | null): Promise<{ novas: number; repetidas: number; ligadas: number; meses: string[] }> {
  return ok(await banco().rpc('importar_extrato', { p_linhas: linhas, p_conta: conta }))
}

export async function classificarExtrato(linha: string, tipo: TipoLinha): Promise<void> {
  ok(await banco().rpc('classificar_extrato', { p_linha: linha, p_tipo: tipo, p_lembrar: true }))
}

export async function ligarExtrato(linha: string, itens: { tipo: Vinculo['tipo']; id: string }[]): Promise<void> {
  ok(await banco().rpc('ligar_extrato', { p_linha: linha, p_itens: itens }))
}

/** Procura as notas das saídas ainda sem ligação (boleto lançado depois de subir o extrato). */
export async function procurarNotasExtrato(mes: string): Promise<number> {
  return ok<number>(await banco().rpc('procurar_notas_extrato', { p_mes: mes }))
}

/** "O que foi" da linha do extrato (vazio apaga). */
export async function oQueFoiExtrato(linha: string, texto: string): Promise<void> {
  ok(await banco().rpc('o_que_foi_extrato', { p_linha: linha, p_texto: texto }))
}

/** Destinos do saque (U37): substitui os anteriores; lista vazia apaga. Pagamento é a ligação de sempre. */
export async function destinosSaque(linha: string, destinos: DestinoSaque[]): Promise<void> {
  ok(await banco().rpc('destinos_saque', {
    p_linha: linha,
    p_destinos: destinos.map((d) => ({ tipo: d.tipo, valor: d.valor, van_id: d.van_id ?? null, texto: d.texto ?? null })),
  }))
}

/** Baixa do cliente pelo extrato (U38): por entrada de cliente, a sugestão e as baixas feitas. */
export type BaixaCliente = { cliente_id: string; cliente: string; valor: number; estornado: boolean; ja_existia?: boolean }
/** Sugestões das entradas sem baixa (U67): só clientes com valor em aberto; "já baixado" = baixa do comprovante sem Pix. */
export type CandidatoCliente = { cliente_id: string; cliente: string; em_aberto: number; nivel: 'provavel' | 'talvez'; motivo: string }
export type BaixaSemPix = { pagamento_id: string; cliente_id: string; cliente: string; data: string }
export type SugestoesLinha = { candidatos: CandidatoCliente[]; ja_baixado: BaixaSemPix[] }
export type ClientesLinha = { linha_id: string; sugerido: string | null; baixas: BaixaCliente[]; sugestoes: SugestoesLinha | null }

/** Antes de mostrar, liga sozinho os Pix que só podem ser de uma baixa feita pelo comprovante (U67). */
export async function extratoClientesMes(mes: string, conta: string | null): Promise<Map<string, ClientesLinha>> {
  ok<number>(await banco().rpc('conciliar_extrato_clientes', { p_mes: mes, p_conta: conta }))
  const r = ok<ClientesLinha[]>(await banco().rpc('extrato_clientes_mes', { p_mes: mes, p_conta: conta }))
  return new Map(r.map((x) => [x.linha_id, {
    ...x,
    baixas: x.baixas.map((b) => ({ ...b, valor: Number(b.valor) })),
    sugestoes: x.sugestoes
      ? { ...x.sugestoes, candidatos: x.sugestoes.candidatos.map((c) => ({ ...c, em_aberto: Number(c.em_aberto) })) }
      : null,
  }]))
}

/** Clientes em aberto × extrato (U67): para cada cliente com valor em aberto, os Pix sem dono que podem ser dele. */
export type PixPossivel = { linha_id: string; data: string; nome: string | null; valor: number; nivel: 'provavel' | 'talvez'; motivo: string }
export type AbertoComPix = { cliente_id: string; cliente: string; em_aberto: number; pix: PixPossivel[] }
export async function emAbertoComPix(conta: string | null): Promise<{ clientes: AbertoComPix[]; sem_pix: number }> {
  const r = ok<{ clientes: AbertoComPix[]; sem_pix: number }>(await banco().rpc('em_aberto_com_pix', { p_conta: conta }))
  return {
    sem_pix: r.sem_pix,
    clientes: r.clientes.map((c) => ({ ...c, em_aberto: Number(c.em_aberto), pix: c.pix.map((x) => ({ ...x, valor: Number(x.valor) })) })),
  }
}

/** "É esta baixa": liga o Pix à baixa feita antes pelo comprovante, sem criar outro pagamento. */
export async function ligarBaixaExtrato(linha: string, pagamento: string): Promise<void> {
  ok(await banco().rpc('ligar_baixa_extrato', { p_linha: linha, p_pagamento: pagamento }))
}

/** Dá baixa nas faturas dos clientes (um ou mais, valor de cada); devolve quantos pagamentos criou. */
export async function baixaClienteExtrato(linha: string, clientes: { cliente_id: string; valor: number }[]): Promise<number> {
  return ok<number>(await banco().rpc('baixa_cliente_extrato', { p_linha: linha, p_clientes: clientes }))
}

/** Desfaz a baixa (estorna os pagamentos criados por ela). */
export async function desfazerBaixaExtrato(linha: string): Promise<number> {
  return ok<number>(await banco().rpc('desfazer_baixa_extrato', { p_linha: linha }))
}

/** Grava NF/justificativa; devolve quantas linhas mudaram (com a mesma NF para os outros Pix da pessoa). */
export async function nfExtrato(linha: string, nf: string, justificativa: string, mesmaPessoa: boolean): Promise<number> {
  return ok<number>(await banco().rpc('nf_extrato', {
    p_linha: linha, p_nf: nf, p_justificativa: justificativa, p_mesma_pessoa: mesmaPessoa,
  }))
}

export async function apagarExtratoMes(mes: string, conta: string | null): Promise<number> {
  return ok<number>(await banco().rpc('apagar_extrato_mes', { p_mes: mes, p_conta: conta }))
}

/** Conta bancária da empresa (U32): o extrato sobe para uma conta; cada cartão pode ser ligado a uma. */
export type ContaBancaria = { id: string; nome: string; banco: string | null; agencia: string | null; conta: string | null; ativa: boolean }

export async function listarContasBancarias(): Promise<ContaBancaria[]> {
  return ok<ContaBancaria[]>(await banco().from('conta_bancaria').select('id, nome, banco, agencia, conta, ativa').order('created_at'))
}

/** Cria (id nulo) ou edita uma conta. */
export async function salvarContaBancaria(c: Omit<ContaBancaria, 'id'> & { id: string | null }): Promise<string> {
  return ok<string>(await banco().rpc('salvar_conta_bancaria', {
    p_id: c.id, p_nome: c.nome, p_banco: c.banco, p_agencia: c.agencia, p_conta: c.conta, p_ativa: c.ativa,
  }))
}

/** Liga o cartão a uma conta (nula = sem conta). */
export async function contaDoCartao(cartao: string, conta: string | null): Promise<void> {
  ok(await banco().rpc('conta_do_cartao', { p_cartao: cartao, p_conta: conta }))
}
