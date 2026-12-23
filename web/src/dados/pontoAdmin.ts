import { mensagemErro } from '../lib/erros'
import type { PontoDia } from '../lib/ponto'
import { supabase } from '../lib/supabase'

function banco() {
  if (!supabase) throw new Error('O sistema ainda não está ligado ao banco.')
  return supabase
}
function ok<T>(r: { data: T | null; error: { code?: string; message?: string } | null }): T {
  if (r.error) throw new Error(mensagemErro(r.error))
  return r.data as T
}

export type DiaPontoAdmin = PontoDia & {
  data: string
  corrigido_em: string | null
  corrigido_por: string | null
  motivo_correcao: string | null
}
export type PendentePonto = { prestador_id: string; data: string; motivo: string }
export type SemanaPonto = {
  pessoas: { id: string; nome: string }[]
  /** prestador → dias com ponto na semana */
  dias: Record<string, DiaPontoAdmin[]>
  pendentes: PendentePonto[]
  /** dias de meio expediente da semana (ponto só com entrada e saída) */
  meios?: string[]
}

type LinhaBanco = PontoDia & { prestador_id: string; data: string; corrigido_em: string | null; motivo_correcao: string | null;
  corrigido: { nome: string } | null }

/** Ponto da semana (de `de` a `ate`) de quem recebe por hora, com os dias pendentes. Só o admin. */
export async function carregarSemanaPonto(de: string, ate: string): Promise<SemanaPonto> {
  const b = banco()
  const [pr, pt, pd, me] = await Promise.all([
    b.from('prestador').select('id, nome, ativo').eq('forma_pagamento', 'hora').order('nome'),
    b.from('ponto').select('prestador_id, data, entrada, saida_almoco, volta_almoco, saida, corrigido_em, motivo_correcao, corrigido:usuario!ponto_corrigido_por_fkey(nome)')
      .gte('data', de).lte('data', ate).order('data'),
    b.rpc('pontos_pendentes', { p_de: de, p_ate: ate }),
    b.from('feriado').select('data').gte('data', de).lte('data', ate).eq('abrangencia', 'empresa').eq('meio_expediente', true),
  ])
  const linhas = ok(pt) as unknown as LinhaBanco[]
  const meios = new Set(ok<{ data: string }[]>(me).map((x) => x.data))
  const dias: Record<string, DiaPontoAdmin[]> = {}
  for (const l of linhas) {
    (dias[l.prestador_id] ??= []).push({
      data: l.data, entrada: l.entrada, saida_almoco: l.saida_almoco, volta_almoco: l.volta_almoco, saida: l.saida,
      corrigido_em: l.corrigido_em, corrigido_por: l.corrigido?.nome ?? null, motivo_correcao: l.motivo_correcao,
      meio: meios.has(l.data),
    })
  }
  const pendentes = (ok(pd) as PendentePonto[]).map((p) => ({ prestador_id: p.prestador_id, data: p.data, motivo: p.motivo }))
  // inativos só aparecem se tiverem ponto ou pendência na semana
  const pessoas = (ok(pr) as { id: string; nome: string; ativo: boolean }[])
    .filter((p) => p.ativo || dias[p.id] || pendentes.some((x) => x.prestador_id === p.id))
    .map(({ id, nome }) => ({ id, nome }))
  return { pessoas, dias, pendentes, meios: [...meios] }
}

export async function corrigirPonto(prestador: string, data: string, c: { entrada: string | null; saida_almoco: string | null;
  volta_almoco: string | null; saida: string | null; motivo: string }): Promise<void> {
  ok(await banco().rpc('corrigir_ponto', {
    p_prestador: prestador, p_data: data, p_entrada: c.entrada, p_saida_almoco: c.saida_almoco,
    p_volta_almoco: c.volta_almoco, p_saida: c.saida, p_motivo: c.motivo,
  }))
}
