import { buscarTudo } from '../lib/paginar'
import { supabase } from '../lib/supabase'
import { mensagemErro } from '../lib/erros'
import { clienteNoEndereco, nomeDoLocal, type EnderecoDoDia } from '../lib/enderecoCliente'
import { avisoAparece, textoComDia } from '../lib/sino'
import { hojeSP } from '../lib/van'
import type { TipoAvisoVan } from '../lib/avisosVan'
import type { Pesos } from '../lib/capacidade'
import type { Porte } from '../lib/pets'
import { contarMensaisDoMes } from '../lib/encaixe'
import { limiteDoDia, temMeioExpediente } from '../lib/capacidade'
import { carregarCapacidade } from './capacidade'
import { diasDaSemana, montarSemana, type AtendimentoSemana, type FeriadoSemana, type Semana } from '../lib/visaoSemana'
import type {
  AtendimentoDia, DisponibilidadeDia, EscalaDia, FeriadoDia, Frequencia, Papel, PrestadorDia, Van,
} from '../lib/planejamento'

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
  /** de que é feito o número do botão Pendências (igual no Painel) */
  pendencias: { pedidos: number; mensais: number }
  /** minutos de espera até o card acender (Cadastros) */
  minutosAlerta: number
  /** dias da semana em que a empresa trabalha (ISO: 1 = segunda, 7 = domingo; Configurações › Empresa) */
  diasTrabalho?: number[]
  /** U82: limite de pets por van/dia e peso de cada serviço (sem isso, a Agenda não mostra a carga) */
  capacidade?: { limite: number; pesos: Pesos }
}

const CAMPOS_ATENDIMENTO = `id, data, van_id, ordem, situacao, janela_inicio, janela_fim, origem, alterado_manualmente, data_projetada, adiantou_semanal, motivo_cancelamento, cancelado_no_dia,
  hora_no_local, hora_iniciado, hora_finalizado, hora_entregue, hora_a_caminho, alerta_motivo, alerta_em, alerta_respondido_em, mandar_descer_em, recado_equipe, recado_problema, resposta_suporte, resposta_suporte_em, conflito_conferir,
  recorrencia!atendimento_recorrencia_id_fkey(frequencia), endereco_id, endereco_avulso, observacao_dia,
  endereco:endereco_cliente!atendimento_endereco_id_fkey(nome, torre, apto, rua, numero, bairro, cidade, recado_equipe, condominio:condominio!endereco_cliente_condominio_id_fkey(id, nome, bairro, cidade, tipo, complexo)),
  cliente!atendimento_cliente_id_fkey(id, nome, torre, apto, rua, numero, bairro, cidade, empresa_nome, restricao_horario, condominio!cliente_condominio_id_fkey(id, nome, bairro, cidade, tipo, complexo)),
  itens:atendimento_item!atendimento_item_atendimento_id_fkey(id, origem, feito, g, pet!atendimento_item_pet_id_fkey(id, nome, porte, raca!pet_raca_id_fkey(porte_padrao)), servico!atendimento_item_servico_id_fkey(id, nome)),
  fotos:atendimento_foto!atendimento_foto_atendimento_id_fkey(foto, observacao_id),
  observacoes:observacao_equipe!observacao_equipe_atendimento_id_fkey(id, origem, texto, hora),
  pedidos:pedido_encaixe!pedido_encaixe_atendimento_id_fkey(id),
  mensal:cliente!atendimento_cliente_id_fkey(cliente_mensal!cliente_mensal_cliente_id_fkey(ativo))`

type AtendimentoBanco = Omit<AtendimentoDia, 'frequencia'> & {
  recorrencia: { frequencia: Frequencia } | null
  pedidos?: { id: string }[] | null
  mensal?: { cliente_mensal: { ativo: boolean } | { ativo: boolean }[] | null } | null
  endereco: EnderecoDoDia<AtendimentoDia['cliente']['condominio']> | null
}

/** Tudo o que a tela do dia mostra, numa ida só. */
export async function carregarDia(data: string): Promise<Dia> {
  const b = banco()
  const [vans, atendimentos, escala, prestadores, disponibilidade, feriados, pedidos, empresa, mensais, capacidade] = await Promise.all([
    b.from('van').select('id, nome, limite_pets').eq('ativa', true).order('nome'),
    buscarTudo((de, ate) =>
      b.from('atendimento').select(CAMPOS_ATENDIMENTO).eq('data', data).order('ordem').order('id').range(de, ate),
    ),
    b.from('escala').select('id, van_id, prestador_id, funcao, confirmado_em').eq('data', data),
    b.from('prestador').select('id, nome, funcao, funcoes').eq('ativo', true).order('nome'),
    b.from('disponibilidade').select('prestador_id, vem, comentario').eq('data', data),
    b.from('feriado').select('id, nome, abrangencia, cidade, meio_expediente, trabalha').eq('data', data),
    b.from('pedido_encaixe').select('id', { count: 'exact', head: true }).eq('situacao', 'aberto'),
    b.from('empresa').select('minutos_espera_alerta, dias_trabalho').limit(1).maybeSingle(),
    // mensais sem dia fixo na vez também contam no botão Pendências (Thábata 15/12); erro aqui não derruba o dia
    b.rpc('mensais_a_encaixar'),
    // U82: erro aqui também não derruba o dia (só some a carga "9 de 10")
    carregarCapacidade().catch(() => undefined),
  ])
  if (pedidos.error) throw new Error(mensagemErro(pedidos.error))
  const meio = temMeioExpediente(ok<FeriadoDia[]>(feriados))
  return {
    data,
    // meio expediente: o limite do dia já sai pela metade
    vans: ok<Van[]>(vans).map((v) => ({ ...v, limite_pets: v.limite_pets == null ? v.limite_pets : limiteDoDia(v.limite_pets, meio) })),
    // U64: o card mostra o endereço do dia (outro endereço do cliente ou avulso) e a parada segue ele
    atendimentos: (ok(atendimentos) as unknown as AtendimentoBanco[]).map(({ recorrencia, endereco, pedidos, mensal, ...a }) => ({
      ...a,
      // cor do card (Tata 20/12): pedido da aba Pendências e cliente mensal sem dia fixo
      doPedido: (pedidos ?? []).length > 0,
      mensalSemDia: [mensal?.cliente_mensal ?? []].flat().some((m) => m.ativo),
      cliente: clienteNoEndereco(a.cliente, endereco, a.endereco_avulso),
      local: nomeDoLocal(endereco, a.endereco_avulso),
      frequencia: recorrencia?.frequencia ?? null,
    })),
    escala: ok<EscalaDia[]>(escala),
    prestadores: ok<PrestadorDia[]>(prestadores),
    disponibilidade: ok<DisponibilidadeDia[]>(disponibilidade),
    feriados: ok<FeriadoDia[]>(feriados),
    pendencias: { pedidos: pedidos.count ?? 0, mensais: contarMensaisDoMes(mensais.data) },
    minutosAlerta: (ok(empresa) as { minutos_espera_alerta: number } | null)?.minutos_espera_alerta ?? 10,
    diasTrabalho: (ok(empresa) as { dias_trabalho?: number[] | null } | null)?.dias_trabalho ?? undefined,
    capacidade: capacidade && { ...capacidade, limite: limiteDoDia(capacidade.limite, meio) },
  }
}

type SemanaBanco = Omit<AtendimentoSemana, 'cliente'> & {
  cliente: AtendimentoDia['cliente']
  endereco?: EnderecoDoDia<AtendimentoDia['cliente']['condominio']> | null
  endereco_avulso?: string | null
  recorrencia: { frequencia: Frequencia } | null
  pedidos?: { id: string }[] | null
  mensal?: { cliente_mensal: { ativo: boolean }[] | { ativo: boolean } | null } | null
}

/** U58: visão da semana (segunda a sábado): vans ativas, atendimentos e feriados numa ida só ao banco. */
export async function carregarSemana(segunda: string): Promise<Semana> {
  const b = banco()
  const sabado = diasDaSemana(segunda)[5]
  const [vans, atendimentos, feriados] = await Promise.all([
    b.from('van').select('id, nome').eq('ativa', true).order('nome'),
    buscarTudo((de, ate) =>
      b.from('atendimento')
        .select(`id, data, van_id, situacao, ordem, origem, data_projetada, adiantou_semanal, endereco_id, endereco_avulso,
          endereco:endereco_cliente!atendimento_endereco_id_fkey(nome, torre, apto, rua, numero, bairro, cidade, condominio:condominio!endereco_cliente_condominio_id_fkey(id, nome, bairro, cidade, tipo, complexo)),
          recorrencia!atendimento_recorrencia_id_fkey(frequencia),
          pedidos:pedido_encaixe!pedido_encaixe_atendimento_id_fkey(id),
          mensal:cliente!atendimento_cliente_id_fkey(cliente_mensal!cliente_mensal_cliente_id_fkey(ativo)),
          cliente!atendimento_cliente_id_fkey(nome, torre, apto, rua, numero, bairro, cidade, empresa_nome, condominio!cliente_condominio_id_fkey(id, nome, bairro, cidade, tipo)),
          itens:atendimento_item!atendimento_item_atendimento_id_fkey(pet_id, feito)`)
        .gte('data', segunda).lte('data', sabado).order('id').range(de, ate),
    ),
    b.from('feriado').select('id, data, nome, abrangencia, cidade, meio_expediente, trabalha').gte('data', segunda).lte('data', sabado),
  ])
  return montarSemana(
    segunda,
    ok<Van[]>(vans),
    (ok(atendimentos) as unknown as SemanaBanco[]).map(({ recorrencia, pedidos, mensal, endereco, endereco_avulso, ...a }) => ({
      ...a,
      // mesmo endereço que a visão do dia mostra (outro endereço do cliente ou o avulso só deste dia)
      cliente: clienteNoEndereco(a.cliente, endereco ?? null, endereco_avulso ?? null),
      frequencia: recorrencia?.frequencia ?? null,
      doPedido: (pedidos ?? []).length > 0,
      mensalSemDia: [mensal?.cliente_mensal ?? []].flat().some((m) => m.ativo),
    })),
    ok<FeriadoSemana[]>(feriados),
  )
}

/** Cria os dias que faltam das próximas 8 semanas (as posições-padrão viram atendimentos). */
export async function projetarAgenda(): Promise<number> {
  return ok<number>(await banco().rpc('projetar_agenda'))
}

/** Quem tem dia de costume entra sozinho na escala desta semana e da próxima (só lugar vazio). Devolve quantos entraram. */
export async function puxarEscala(): Promise<number> {
  return ok<number>(await banco().rpc('puxar_escala'))
}

/** Arrastar: põe o atendimento na posição (1 = primeiro) da van, renumerando as duas listas. */
/** `motivo`: obrigatório para trocar de van um atendimento finalizado (R68) */
export async function moverAtendimento(id: string, vanId: string, posicao: number, motivo?: string) {
  // p_posicao é int no banco: "fim da lista" (Number.MAX_SAFE_INTEGER) estourava e a troca não acontecia
  const pos = Math.max(1, Math.min(Math.trunc(posicao), 2147483647))
  ok(await banco().rpc('mover_atendimento', { p_atendimento: id, p_van: vanId, p_posicao: pos, p_motivo: motivo ?? null }))
}

export type MudancasDia = {
  data?: string
  van_id?: string
  janela_inicio?: string | null
  janela_fim?: string | null
  /** U64: outro endereço do cliente neste dia, ou um endereço só deste dia (mandar os dois juntos) */
  endereco_id?: string | null
  endereco_avulso?: string | null
  /** observação do Carlos só deste dia (Tata 23/12) */
  observacao_dia?: string | null
}

/**
 * "Editar" e "Reagendar esta data": mudar a data, trocar de van, mudar janela, pets e serviços de um atendimento ainda
 * agendado, numa transação só no banco. `itens` null = mantém os pets e serviços.
 */
export async function editarAtendimento(id: string, mudancas: MudancasDia, itens: { pet_id: string; servico_id: string }[] | null) {
  ok(await banco().rpc('editar_atendimento', { p_atendimento: id, p_mudancas: mudancas, p_itens: itens }))
}

/** Cancelar o dia (nunca apagar; só enquanto agendado) ou reativar, pelas funções do banco. */
export async function mudarSituacao(id: string, situacao: 'cancelado' | 'agendado') {
  const funcao = situacao === 'cancelado' ? 'cancelar_atendimento' : 'reativar_atendimento'
  ok(await banco().rpc(funcao, { p_atendimento: id }))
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
  /** U64: nulos = endereço do cadastro */
  endereco_id?: string | null
  endereco_avulso?: string | null
  /** observação do Carlos só deste dia (Tata 23/12) */
  observacao_dia?: string | null
}

/** Atendimento avulso no fim da lista da van (uma transação só no banco). */
export async function criarAvulso(n: NovoAvulso): Promise<string> {
  const { itens, origem = 'manual', ...campos } = n
  return ok<string>(await banco().rpc('criar_atendimento', { p_dados: { ...campos, origem }, p_itens: itens }))
}

/**
 * Troca quem está num lugar da escala (motorista ou banho e tosa) daquele dia e van.
 * `prestadorId` nulo tira a pessoa. Se ela estava em outra van no dia, sai de lá.
 * Trocar a pessoa apaga a confirmação da van (ela confirma de novo). Uma transação só no banco.
 */
export async function salvarEscala(data: string, vanId: string, papel: Papel, prestadorId: string | null) {
  ok(await banco().rpc('salvar_escala', { p_data: data, p_van: vanId, p_papel: papel, p_prestador: prestadorId }))
}

// ---------------------------------------------------------------- avulso: cadastros

export type ClienteOpcao = {
  id: string
  nome: string
  torre: string | null
  apto: string | null
  bairro: string | null
  rua?: string | null
  numero?: string | null
  condominio: { nome: string; bairro: string | null } | null
  /** nomes dos pets: a busca acha o cliente pelo pet e ajuda a separar clientes de mesmo nome (Thábata 16/12) */
  pets?: { nome: string }[] | null
}

export async function listarClientesAtivos(): Promise<ClienteOpcao[]> {
  const { data, error } = await buscarTudo((de, ate) =>
    banco()
      .from('cliente')
      .select('id, nome, torre, apto, bairro, rua, numero, condominio!cliente_condominio_id_fkey(nome, bairro), pets:pet!pet_cliente_id_fkey(nome)')
      .eq('ativo', true)
      .order('nome')
      .order('id')
      .range(de, ate),
  )
  if (error) throw new Error(mensagemErro(error))
  return data as unknown as ClienteOpcao[]
}

export async function listarPetsCliente(clienteId: string): Promise<{ id: string; nome: string; porte: string | null; raca?: { porte_padrao: Porte | null } | null }[]> {
  return ok(await banco().from('pet').select('id, nome, porte, raca!pet_raca_id_fkey(porte_padrao)').eq('cliente_id', clienteId).eq('ativo', true).order('nome')) as unknown as { id: string; nome: string; porte: string | null; raca: { porte_padrao: Porte | null } | null }[]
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
    .on('postgres_changes', { event: '*', schema: 'public', table: 'aviso' }, avisar)
    .subscribe()
  return () => {
    clearTimeout(espera)
    void s.removeChannel(canal)
  }
}

// ---------------------------------------------------------------- avisos (sino) e finalizar pelo Carlos

/** `link`: tela que o aviso abre (avisos do que parece erro, Thábata 16/12) */
export type AvisoBanco = { id: string; tipo: string; texto: string; data: string | null; created_at: string; link?: string | null
  /** cliente do atendimento, para o "Guardar na ficha" da observação da van */
  atendimento?: { cliente_id: string } | null }

/** O que parece erro (cliente repetido, 2x no dia, dia sem finalizar, valor estranho, cadastro incompleto, fatura parada). */
export async function gerarAvisosPareceErro(): Promise<number> {
  return ok<number>(await banco().rpc('gerar_avisos_parece_erro'))
}

/** Licenciamento e multas das vans: cria os avisos dos marcos já alcançados (não duplica). */
export async function gerarAvisosVans(): Promise<number> {
  return ok<number>(await banco().rpc('gerar_avisos_vans'))
}

/** Contas fixas do mês e avisos de contas a pagar (U23): não duplica. */
export async function atualizarContasAPagar(): Promise<number> {
  return ok<number>(await banco().rpc('atualizar_contas_a_pagar'))
}

/** Avisos ainda não vistos (conflitos, escala diferente, sem preço…), mais novos primeiro. */
let telasOuvindo = 0
/** Avisa quando um aviso nasce, muda ou sai (cada tela com o seu canal: duas podem ouvir ao mesmo tempo). */
export function assinarAvisos(aoMudar: () => void, atrasoMs = 400): () => void {
  if (!supabase) return () => {}
  const s = supabase
  let espera: ReturnType<typeof setTimeout> | undefined
  const canal = s
    .channel(`avisos-${++telasOuvindo}`)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'aviso' }, () => {
      clearTimeout(espera)
      espera = setTimeout(aoMudar, atrasoMs)
    })
    .subscribe()
  return () => {
    clearTimeout(espera)
    void s.removeChannel(canal)
  }
}

export async function listarAvisos(): Promise<AvisoBanco[]> {
  const l = ok(await banco().from('aviso').select('id, tipo, texto, data, created_at, link, atendimento!aviso_atendimento_id_empresa_fk(cliente_id)')
    .is('resolvido_em', null).order('created_at', { ascending: false }).limit(100)) as unknown as AvisoBanco[] | null
  const hoje = hojeSP()
  return (l ?? []).filter((a) => avisoAparece(a.tipo)).flatMap((a) => {
    const texto = textoComDia(a, hoje)
    return texto === null ? [] : [{ ...a, texto }]
  })
}

/** Marca o aviso como visto; sem outro aviso aberto do atendimento, a etiqueta "conferir" sai (R38). */
/** Tata 19/12: resposta do Carlos ao Suporte; a van vê no card do atendimento. */
/** `tipo`: qual pedido da van a resposta fecha */
export async function responderSuporte(atendimentoId: string, texto: string, tipo: TipoAvisoVan): Promise<void> {
  ok(await banco().rpc('responder_suporte', { p_atendimento: atendimentoId, p_texto: texto, p_tipo: tipo }))
}

export async function marcarAvisoVisto(id: string): Promise<void> {
  ok(await banco().rpc('resolver_aviso', { p_aviso: id }))
}

/** "Conferido" no card: marca vistos os avisos do atendimento e tira a etiqueta "conferir". */
export async function conferirAtendimento(atendimentoId: string): Promise<void> {
  ok(await banco().rpc('conferir_atendimento', { p_atendimento: atendimentoId }))
}

/** O Carlos finaliza depois ("esqueceu"): a mesma função da van, com a hora de agora. */
export async function finalizarPeloCarlos(
  atendimentoId: string, itensFeitos: string[], aMais: { pet_id: string; servico_id: string }[] = [],
): Promise<void> {
  ok(await banco().rpc('finalizar_atendimento', {
    p_id: crypto.randomUUID(), p_atendimento: atendimentoId, p_hora_celular: new Date().toISOString(),
    p_itens_feitos: itensFeitos, p_a_mais: aMais,
  }))
}

export type AgendadoAchado = { id: string; data: string; van: string | null; cliente: string }

/**
 * Busca rápida da Agenda (Thábata 17/12): próximos atendimentos (de `desde` em diante, sem os cancelados) de
 * clientes cujo nome tem o trecho digitado. Até 8, do mais perto para o mais longe.
 */
export async function buscarAgendados(trecho: string, desde: string): Promise<AgendadoAchado[]> {
  type Linha = { id: string; data: string; van: { nome: string } | null; cliente: { nome: string } }
  const r = ok(await banco().from('atendimento')
    .select('id, data, van!atendimento_van_id_fkey(nome), cliente!atendimento_cliente_id_fkey!inner(nome)')
    .ilike('cliente.nome', `%${trecho}%`).gte('data', desde).neq('situacao', 'cancelado')
    .order('data').order('ordem').limit(8)) as unknown as Linha[] | null
  return (r ?? []).map((l) => ({ id: l.id, data: l.data, van: l.van?.nome ?? null, cliente: l.cliente.nome }))
}

/** Preço do pet e serviço na data (preço próprio, da raça ou da tabela), para o serviço a mais do "Finalizar". */
export async function precoDoDia(petId: string, servicoId: string, data: string): Promise<number | null> {
  const v = ok<number | string | null>(await banco().rpc('preco_vigente', { p_pet: petId, p_servico: servicoId, p_data: data }))
  return v == null ? null : Number(v)
}

/** Linha do serviço no atendimento (o "a mais" só ganha id depois de finalizado). */
export async function itemDoAtendimento(atendimentoId: string, petId: string, servicoId: string): Promise<string | null> {
  const r = ok<{ id: string }[]>(await banco().from('atendimento_item').select('id')
    .eq('atendimento_id', atendimentoId).eq('pet_id', petId).eq('servico_id', servicoId).limit(1))
  return r[0]?.id ?? null
}

/** Atendimento que já começou e não aconteceu: o Carlos cancela com motivo (horas e toques da van ficam). */
export async function marcarNaoAtendido(atendimentoId: string, motivo: string): Promise<void> {
  ok(await banco().rpc('marcar_nao_atendido', { p_atendimento: atendimentoId, p_motivo: motivo }))
}

/** Regra da agenda fixa deste atendimento, para mostrar as próximas datas no Cancelar. */
export async function regraDoAtendimento(id: string): Promise<{ frequencia: 'quinzenal'; intervalo_semanas: number | null; data_base: string | null; semana_do_mes: null; dia_semana: number } | null> {
  const r = ok(await banco().from('atendimento')
    .select('recorrencia!atendimento_recorrencia_id_fkey(frequencia, intervalo_semanas, data_base, semana_do_mes, dia_semana)').eq('id', id).maybeSingle())
  return ((r as unknown as { recorrencia: unknown } | null)?.recorrencia ?? null) as never
}

/** Tata 29/12: este dia sai e a quinzena passa a contar da data nova, na van e na posição da lista escolhidas. */
export async function mudarQuinzena(id: string, data: string, vanId: string | null, posicao: number | null): Promise<void> {
  ok(await banco().rpc('mudar_quinzena', { p_atendimento: id, p_data: data, p_van: vanId, p_posicao: posicao }))
}
