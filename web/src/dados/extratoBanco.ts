import { mensagemErro } from '../lib/erros'
import type { LinhaExtrato, LinhaLida, TipoLinha, Vinculo } from '../lib/extratoBanco'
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

export async function extratoMes(mes: string): Promise<ExtratoMes> {
  const r = ok<ExtratoMes>(await banco().rpc('extrato_mes', { p_mes: mes }))
  return {
    ...r,
    linhas: r.linhas.map((l) => ({
      ...l, valor: Number(l.valor), saldo: num(l.saldo),
      vinculos: l.vinculos.map((v) => ({ ...v, valor: Number(v.valor) })),
    })),
    sem_ligacao: r.sem_ligacao.map((i) => ({ ...i, valor: Number(i.valor) })),
    resumo: {
      entradas: Number(r.resumo.entradas), saidas: Number(r.resumo.saidas), clientes: Number(r.resumo.clientes),
      dinheiro_vans: Number(r.resumo.dinheiro_vans), pendentes: Number(r.resumo.pendentes),
    },
  }
}

export async function extratoMeses(ano: number): Promise<MesExtrato[]> {
  return ok<MesExtrato[]>(await banco().rpc('extrato_meses', { p_ano: ano }))
}

export async function importarExtrato(linhas: LinhaLida[]): Promise<{ novas: number; repetidas: number; ligadas: number; meses: string[] }> {
  return ok(await banco().rpc('importar_extrato', { p_linhas: linhas }))
}

export async function classificarExtrato(linha: string, tipo: TipoLinha): Promise<void> {
  ok(await banco().rpc('classificar_extrato', { p_linha: linha, p_tipo: tipo, p_lembrar: true }))
}

export async function ligarExtrato(linha: string, itens: { tipo: Vinculo['tipo']; id: string }[]): Promise<void> {
  ok(await banco().rpc('ligar_extrato', { p_linha: linha, p_itens: itens }))
}

/** Grava NF/justificativa; devolve quantas linhas mudaram (com a mesma NF para os outros Pix da pessoa). */
export async function nfExtrato(linha: string, nf: string, justificativa: string, mesmaPessoa: boolean): Promise<number> {
  return ok<number>(await banco().rpc('nf_extrato', {
    p_linha: linha, p_nf: nf, p_justificativa: justificativa, p_mesma_pessoa: mesmaPessoa,
  }))
}

export async function apagarExtratoMes(mes: string): Promise<number> {
  return ok<number>(await banco().rpc('apagar_extrato_mes', { p_mes: mes }))
}
