import { buscarTudo } from '../lib/paginar'
import { mensagemErro } from '../lib/erros'
import { supabase } from '../lib/supabase'
import { montarVansNosDias, proximasDatas, type AtendimentoCarga, type Local, type Pesos, type VanNoDia } from '../lib/capacidade'

function banco() {
  if (!supabase) throw new Error('O sistema ainda não está ligado ao banco.')
  return supabase
}
function ok<T>(r: { data: T | null; error: { code?: string; message?: string } | null }): T {
  if (r.error) throw new Error(mensagemErro(r.error))
  return r.data as T
}

type ClienteLocal = {
  bairro: string | null
  cep: string | null
  condominio: { id: string; bairro: string | null; complexo: string | null } | null
}
const CAMPOS_LOCAL = 'bairro, cep, condominio!cliente_condominio_id_fkey(id, bairro, complexo)'

export function localDoCliente(c: ClienteLocal | null | undefined): Local {
  return {
    condominioId: c?.condominio?.id ?? null,
    complexo: c?.condominio?.complexo ?? null,
    bairro: c?.condominio?.bairro ?? c?.bairro ?? null,
    cep: c?.cep ?? null,
  }
}

/** Limite de pets por van/dia (Configurações › Empresa) e peso de cada serviço (Configurações › Empresa). */
export async function carregarCapacidade(): Promise<{ limite: number; pesos: Pesos }> {
  const b = banco()
  const [empresa, servicos] = await Promise.all([
    b.from('empresa').select('limite_pets_van').limit(1).maybeSingle(),
    b.from('servico').select('id, peso_capacidade'),
  ])
  return {
    limite: ok<{ limite_pets_van: number } | null>(empresa)?.limite_pets_van ?? 10,
    pesos: new Map(ok<{ id: string; peso_capacidade: number | string }[]>(servicos).map((s) => [s.id, Number(s.peso_capacidade) || 0])),
  }
}

export type DadosSugestao = { opcoes: VanNoDia[]; local: Local; limite: number; pesos: Pesos }

/** U82: vans com expediente nos próximos `dias` a partir de `inicio`, com a carga e os lugares de cada uma. */
export async function carregarSugestoesEncaixe(clienteId: string, inicio: string, dias = 14, semOCliente = false): Promise<DadosSugestao> {
  const b = banco()
  const datas = proximasDatas(inicio, dias)
  const fim = datas[datas.length - 1]
  const [cliente, vans, atendimentos, escala, feriados, empresa, capacidade] = await Promise.all([
    b.from('cliente').select(CAMPOS_LOCAL).eq('id', clienteId).maybeSingle(),
    b.from('van').select('id, nome, limite_pets').eq('ativa', true).order('nome'),
    buscarTudo((de, ate) =>
      b.from('atendimento')
        .select(`data, van_id, situacao, cliente_id, cliente!atendimento_cliente_id_fkey(${CAMPOS_LOCAL}),
          itens:atendimento_item!atendimento_item_atendimento_id_fkey(pet_id, servico_id)`)
        .gte('data', inicio).lte('data', fim).neq('situacao', 'cancelado').order('id').range(de, ate),
    ),
    b.from('escala').select('data, van_id').gte('data', inicio).lte('data', fim),
    b.from('feriado').select('data, abrangencia, meio_expediente, trabalha').gte('data', inicio).lte('data', fim),
    b.from('empresa').select('dias_trabalho').limit(1).maybeSingle(),
    carregarCapacidade(),
  ])
  type Banco = { cliente_id: string; data: string; van_id: string; situacao: string; cliente: ClienteLocal | null; itens: { pet_id: string | null; servico_id: string | null }[] }
  const lista: AtendimentoCarga[] = (ok(atendimentos) as unknown as Banco[])
    // mudar a quinzena: os banhos do próprio cliente não contam como "a van já vai lá"
    .filter((a) => !semOCliente || a.cliente_id !== clienteId).map((a) => ({
    data: a.data,
    van_id: a.van_id,
    situacao: a.situacao,
    local: localDoCliente(a.cliente),
    itens: (a.itens ?? []).map((i) => ({ pet: i.pet_id, servico: i.servico_id })),
  }))
  return {
    local: localDoCliente(ok<ClienteLocal | null>(cliente as never)),
    limite: capacidade.limite,
    pesos: capacidade.pesos,
    opcoes: montarVansNosDias({
      datas,
      vans: ok<{ id: string; nome: string; limite_pets: number | null }[]>(vans),
      atendimentos: lista,
      escala: ok<{ data: string; van_id: string }[]>(escala),
      feriados: ok<{ data: string; abrangencia: string; meio_expediente: boolean | null; trabalha: boolean | null }[]>(feriados),
      diasTrabalho: ok<{ dias_trabalho: number[] | null } | null>(empresa)?.dias_trabalho,
      pesos: capacidade.pesos,
      limite: capacidade.limite,
    }),
  }
}

// ---------------------------------------------------------------- U90: tempos reais (só o admin)
export type TemposReais = {
  dias_minimo: number
  servicos: { servico: string; porte: string | null; n: number; minutos: number }[]
  deslocamento: { n: number; minutos: number | null } | null
  vans: { van_id: string; van: string; limite_pets: number | null; dias: number; carga_media: number | null; uso_medio: number | null; limite_sugerido: number | null }[]
  duplas: { dupla: string; nomes: string; dias: number; carga_media: number | null; uso_medio: number | null; limite_sugerido: number | null }[]
}

export async function carregarTemposReais(): Promise<TemposReais> {
  return ok<TemposReais>(await banco().rpc('tempos_reais', { p_dias: 120 }))
}

/** Limite próprio da van (vazio = volta ao da empresa). Só o admin. */
export async function mudarLimiteVan(vanId: string, limite: number | null): Promise<void> {
  ok(await banco().from('van').update({ limite_pets: limite }).eq('id', vanId))
}
