import type { DadosEscalaSemana, FaltaEscala, LinhaEscala, PessoaEscala } from '../lib/escalaSemana'
import { mensagemErro } from '../lib/erros'
import { somarDias, type Papel } from '../lib/planejamento'
import { supabase } from '../lib/supabase'

function banco() {
  if (!supabase) throw new Error('O sistema ainda não está ligado ao banco.')
  return supabase
}
function ok<T>(r: { data: T | null; error: { code?: string; message?: string } | null }): T {
  if (r.error) throw new Error(mensagemErro(r.error))
  return r.data as T
}

export async function carregarEscalaSemana(segunda: string): Promise<DadosEscalaSemana> {
  const b = banco()
  const sabado = somarDias(segunda, 5)
  const [vans, pessoas, escala, disponibilidade, feriados, empresa] = await Promise.all([
    b.from('van').select('id, nome').eq('ativa', true).order('nome'),
    b.from('prestador')
      .select('id, nome, ativo, funcao, funcoes, sem_custo, forma_pagamento, dias_costume, valores:prestador_valor!prestador_valor_prestador_id_fkey(valor, vigencia_inicio)')
      .order('nome'),
    b.from('escala').select('data, van_id, prestador_id, funcao').gte('data', segunda).lte('data', sabado).order('created_at'),
    b.from('disponibilidade').select('data, prestador_id, vem, comentario').gte('data', segunda).lte('data', sabado),
    b.from('feriado').select('id, data, nome, abrangencia, cidade, meio_expediente, trabalha').gte('data', segunda).lte('data', sabado),
    b.from('empresa').select('dias_trabalho').limit(1).maybeSingle(),
  ])
  return {
    segunda,
    vans: ok(vans),
    pessoas: ok<PessoaEscala[]>(pessoas as never).map((p) => ({ ...p, valores: (p.valores ?? []).map((v) => ({ ...v, valor: Number(v.valor) })) })),
    escala: ok<LinhaEscala[]>(escala as never),
    disponibilidade: ok<FaltaEscala[]>(disponibilidade),
    feriados: ok(feriados) as DadosEscalaSemana['feriados'],
    diasTrabalho: ok<{ dias_trabalho: number[] | null } | null>(empresa)?.dias_trabalho ?? null,
  }
}

export type Lugar = { data: string; vanId: string }

/** Põe a pessoa no lugar; vinda de outra van/dia, quem estava lá volta para o lugar dela (troca). */
export async function moverEscala(prestadorId: string, papel: Papel, para: Lugar, de?: Lugar) {
  ok(await banco().rpc('mover_escala', {
    p_prestador: prestadorId, p_papel: papel, p_data: para.data, p_van: para.vanId, p_de_data: de?.data ?? null, p_de_van: de?.vanId ?? null,
  }))
}

export type EscalaDaPessoa = { data: string; vanId: string; van: string; papel: Papel }

/** Dias em que a pessoa está numa van, a partir de `de` (e até `ate`, se vier). */
export async function escalaDaPessoa(prestadorId: string, de: string, ate?: string): Promise<EscalaDaPessoa[]> {
  const b = banco()
  const consulta = b.from('escala').select('data, van_id, funcao').eq('prestador_id', prestadorId).gte('data', de)
  const [escala, vans] = await Promise.all([(ate ? consulta.lte('data', ate) : consulta).order('data'), b.from('van').select('id, nome')])
  const nome = new Map(ok<{ id: string; nome: string }[]>(vans).map((v) => [v.id, v.nome]))
  return ok<{ data: string; van_id: string; funcao: string }[]>(escala)
    .map((e) => ({ data: e.data, vanId: e.van_id, van: nome.get(e.van_id) ?? 'Van', papel: e.funcao === 'motorista' ? 'motorista' : 'banho' }))
}

/** Grava a falta e tira a pessoa da escala do dia. */
export async function marcarNaoVem(prestadorId: string, data: string, motivo: string | null) {
  ok(await banco().rpc('marcar_nao_vem', { p_prestador: prestadorId, p_data: data, p_motivo: motivo }))
}

/** Repete a semana passada nos lugares vazios; devolve quantas pessoas entraram. */
export async function copiarSemanaPassada(segunda: string): Promise<number> {
  return ok<number>(await banco().rpc('copiar_escala_semana', { p_segunda: segunda }))
}

export async function salvarDiasCostume(prestadorId: string, dias: number[]) {
  ok(await banco().from('prestador').update({ dias_costume: [...dias].sort((a, b) => a - b) }).eq('id', prestadorId).select('id').single())
}
