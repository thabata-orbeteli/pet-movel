import { buscarTudo } from '../lib/paginar'
import { supabase } from '../lib/supabase'
import { mensagemErro } from '../lib/erros'
import type {
  AtendimentoDia, DisponibilidadeDia, EscalaDia, FeriadoDia, Frequencia, Papel, PrestadorDia, Van,
} from '../lib/planejamento'
import { papelDaFuncao } from '../lib/planejamento'

function banco() {
  if (!supabase) throw new Error('O sistema ainda não está ligado ao banco.')
  return supabase
}
function ok<T>(r: { data: T | null; error: { code?: string; message?: string } | null }): T {
  if (r.error) throw new Error(mensagemErro(r.error))
  return r.data as T
}

export type Dia = {
  data: string
  vans: Van[]
  atendimentos: AtendimentoDia[]
  escala: EscalaDia[]
  prestadores: PrestadorDia[]
  disponibilidade: DisponibilidadeDia[]
  feriados: FeriadoDia[]
  pedidosAbertos: number
}

const CAMPOS_ATENDIMENTO = `id, data, van_id, ordem, situacao, janela_inicio, janela_fim, origem, alterado_manualmente,
  hora_no_local, hora_iniciado, hora_finalizado, hora_entregue, alerta_motivo, alerta_em, recado_equipe, conflito_conferir,
  recorrencia(frequencia),
  cliente(id, nome, torre, apto, rua, numero, bairro, cidade, restricao_horario, condominio(id, nome, bairro, cidade)),
  itens:atendimento_item(id, origem, pet(id, nome, porte), servico(id, nome))`

type AtendimentoBanco = Omit<AtendimentoDia, 'frequencia'> & { recorrencia: { frequencia: Frequencia } | null }

/** Tudo o que a tela do dia mostra, numa ida só. */
export async function carregarDia(data: string): Promise<Dia> {
  const b = banco()
  const [vans, atendimentos, escala, prestadores, disponibilidade, feriados, pedidos] = await Promise.all([
    b.from('van').select('id, nome').eq('ativa', true).order('nome'),
    buscarTudo((de, ate) =>
      b.from('atendimento').select(CAMPOS_ATENDIMENTO).eq('data', data).order('ordem').order('id').range(de, ate),
    ),
    b.from('escala').select('id, van_id, prestador_id, funcao, confirmado_em').eq('data', data),
    b.from('prestador').select('id, nome, funcao').eq('ativo', true).order('nome'),
    b.from('disponibilidade').select('prestador_id, vem, comentario').eq('data', data),
    b.from('feriado').select('id, nome, abrangencia, cidade').eq('data', data),
    b.from('pedido_encaixe').select('id', { count: 'exact', head: true }).eq('situacao', 'aberto'),
  ])
  if (pedidos.error) throw new Error(mensagemErro(pedidos.error))
  return {
    data,
    vans: ok<Van[]>(vans),
    atendimentos: (ok(atendimentos) as unknown as AtendimentoBanco[]).map(({ recorrencia, ...a }) => ({
      ...a,
      frequencia: recorrencia?.frequencia ?? null,
    })),
    escala: ok<EscalaDia[]>(escala),
    prestadores: ok<PrestadorDia[]>(prestadores),
    disponibilidade: ok<DisponibilidadeDia[]>(disponibilidade),
    feriados: ok<FeriadoDia[]>(feriados),
    pedidosAbertos: pedidos.count ?? 0,
  }
}

/** Cria os dias que faltam das próximas 8 semanas (as posições-padrão viram atendimentos). */
export async function projetarAgenda(): Promise<number> {
  return ok<number>(await banco().rpc('projetar_agenda'))
}

/** Arrastar: põe o atendimento na posição (1 = primeiro) da van, renumerando as duas listas. */
export async function moverAtendimento(id: string, vanId: string, posicao: number) {
  ok(await banco().rpc('mover_atendimento', { p_atendimento: id, p_van: vanId, p_posicao: posicao }))
}

export type MudancasDia = {
  data?: string
  van_id?: string
  janela_inicio?: string | null
  janela_fim?: string | null
}

/**
 * "Editar este dia": reagendar, trocar de van, mudar janela, pets e serviços de um atendimento ainda
 * agendado, numa transação só no banco. `itens` null = mantém os pets e serviços.
 */
export async function editarAtendimento(id: string, mudancas: MudancasDia, itens: { pet_id: string; servico_id: string }[] | null) {
  ok(await banco().rpc('editar_atendimento', { p_atendimento: id, p_mudancas: mudancas, p_itens: itens }))
}

/** Cancelar o dia (nunca apagar) ou reativar. */
export async function mudarSituacao(id: string, situacao: 'cancelado' | 'agendado') {
  ok(await banco().from('atendimento').update({ situacao }).eq('id', id))
}

export type NovoAvulso = {
  data: string
  van_id: string
  cliente_id: string
  janela_inicio: string | null
  janela_fim: string | null
  itens: { pet_id: string; servico_id: string }[]
  /** Padrão 'manual'; o encaixe usa 'encaixe'. */
  origem?: 'manual' | 'encaixe'
}

/** Atendimento avulso no fim da lista da van. */
export async function criarAvulso(n: NovoAvulso): Promise<string> {
  const b = banco()
  const ultimo = ok<{ ordem: number }[]>(
    await b.from('atendimento').select('ordem').eq('data', n.data).eq('van_id', n.van_id).order('ordem', { ascending: false }).limit(1),
  )
  const { itens, origem = 'manual', ...campos } = n
  const { id } = ok<{ id: string }>(
    await b.from('atendimento').insert({ ...campos, origem, ordem: (ultimo[0]?.ordem ?? 0) + 1 }).select('id').single(),
  )
  // itens repetidos (mesmo pet e serviço) entram uma vez só
  const unicos = [...new Map(itens.map((i) => [`${i.pet_id}|${i.servico_id}`, i])).values()]
  const r = await b.from('atendimento_item').insert(unicos.map((i) => ({ ...i, atendimento_id: id, origem: 'agendado' })))
  if (r.error) {
    // acabou de nascer e ficou sem itens: desfaz para não sobrar um atendimento vazio
    await b.from('atendimento').delete().eq('id', id)
    throw new Error(mensagemErro(r.error))
  }
  return id
}

/**
 * Troca quem está num lugar da escala (motorista ou banho e tosa) daquele dia e van.
 * `prestadorId` nulo tira a pessoa. Se ela estava em outra van no dia, sai de lá.
 * Trocar a pessoa apaga a confirmação da van (ela confirma de novo).
 */
export async function salvarEscala(data: string, vanId: string, papel: Papel, prestadorId: string | null, escala: EscalaDia[], prestadores: PrestadorDia[]) {
  const b = banco()
  const atual = escala.find((s) => s.van_id === vanId && papelDaFuncao(s.funcao) === papel)
  if (atual?.prestador_id === prestadorId) return
  if (!prestadorId) {
    if (atual) ok(await b.from('escala').delete().eq('id', atual.id))
    return
  }
  const pessoa = prestadores.find((p) => p.id === prestadorId)
  if (!pessoa) throw new Error('Pessoa não encontrada.')
  const funcao = papel === 'motorista' ? 'motorista' : pessoa.funcao === 'motorista' ? 'banhista' : pessoa.funcao
  ok(await b.from('escala').delete().eq('data', data).eq('prestador_id', prestadorId))
  if (atual) {
    ok(await b.from('escala').update({ prestador_id: prestadorId, funcao, confirmado_em: null }).eq('id', atual.id))
  } else {
    ok(await b.from('escala').insert({ data, van_id: vanId, prestador_id: prestadorId, funcao }))
  }
}

// ---------------------------------------------------------------- avulso: cadastros

export type ClienteOpcao = {
  id: string
  nome: string
  torre: string | null
  apto: string | null
  bairro: string | null
  condominio: { nome: string; bairro: string | null } | null
}

export async function listarClientesAtivos(): Promise<ClienteOpcao[]> {
  const { data, error } = await buscarTudo((de, ate) =>
    banco()
      .from('cliente')
      .select('id, nome, torre, apto, bairro, condominio(nome, bairro)')
      .eq('ativo', true)
      .order('nome')
      .order('id')
      .range(de, ate),
  )
  if (error) throw new Error(mensagemErro(error))
  return data as unknown as ClienteOpcao[]
}

export async function listarPetsCliente(clienteId: string): Promise<{ id: string; nome: string; porte: string | null }[]> {
  return ok(await banco().from('pet').select('id, nome, porte').eq('cliente_id', clienteId).eq('ativo', true).order('nome'))
}

export async function listarServicosAtivos(): Promise<{ id: string; nome: string }[]> {
  return ok(await banco().from('servico').select('id, nome').eq('ativo', true).order('ordem').order('nome'))
}

// ---------------------------------------------------------------- tempo real

/**
 * Avisa (com um pequeno atraso para juntar eventos) quando mudam os atendimentos, os itens ou a
 * escala do dia. Devolve a função que desassina. Sem banco configurado, não faz nada.
 */
export function assinarDia(data: string, aoMudar: () => void, atrasoMs = 400): () => void {
  if (!supabase) return () => {}
  const s = supabase
  let espera: ReturnType<typeof setTimeout> | undefined
  const avisar = () => {
    clearTimeout(espera)
    espera = setTimeout(aoMudar, atrasoMs)
  }
  const canal = s
    .channel(`planejamento-${data}`)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'atendimento', filter: `data=eq.${data}` }, avisar)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'escala', filter: `data=eq.${data}` }, avisar)
    // item não tem a data: qualquer mudança recarrega (raro fora do dia em andamento)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'atendimento_item' }, avisar)
    .subscribe()
  return () => {
    clearTimeout(espera)
    void s.removeChannel(canal)
  }
}
