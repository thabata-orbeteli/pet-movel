import type { CamposPosicao, Itens, Posicao } from '../lib/agendaFixa'
import type { Viagem } from '../lib/viagem'
import { mensagemErro } from '../lib/erros'
import { supabase } from '../lib/supabase'

function banco() {
  if (!supabase) throw new Error('O sistema ainda não está ligado ao banco.')
  return supabase
}
function ok<T>(r: { data: T | null; error: { code?: string; message?: string } | null }): T {
  if (r.error) throw new Error(mensagemErro(r.error))
  return r.data as T
}

/** Posições-padrão do cliente: as vigentes e futuras primeiro, depois as encerradas (mais novas antes). */
export async function listarPosicoes(clienteId: string): Promise<Posicao[]> {
  const data = ok(
    await banco()
      .from('recorrencia')
      .select(
        'id, frequencia, quinzena, semana_do_mes, intervalo_semanas, data_base, dia_semana, van_id, posicao, janela_inicio, janela_fim, ' +
          'vigencia_inicio, vigencia_fim, endereco_id, endereco_avulso, endereco:endereco_cliente!recorrencia_endereco_id_fkey(nome), van!recorrencia_van_id_fkey(nome), itens:recorrencia_item!recorrencia_item_recorrencia_id_fkey(pet_id, servico_id, pet!recorrencia_item_pet_id_fkey(nome), servico!recorrencia_item_servico_id_fkey(nome))',
      )
      .eq('cliente_id', clienteId)
      .order('vigencia_inicio', { ascending: false }),
  )
  return data as unknown as Posicao[]
}

/** Posição nova a partir de uma data (cria e projeta numa transação só). Devolve o id. */
export async function criarPosicao(clienteId: string, campos: CamposPosicao, vigenciaInicio: string, itens: Itens): Promise<string> {
  return ok<string>(
    await banco().rpc('criar_recorrencia', {
      p_cliente: clienteId,
      p_dados: { ...campos, vigencia_inicio: vigenciaInicio },
      p_itens: itens,
    }),
  )
}

/** "Para sempre a partir de": `itens` null = mantém os pets e serviços. Devolve a posição que vale a partir da data. */
export async function mudarPosicao(id: string, aPartir: string, mudancas: Partial<CamposPosicao>, itens: Itens | null): Promise<string> {
  return ok<string>(
    await banco().rpc('alterar_recorrencia', { p_recorrencia: id, p_a_partir: aPartir, p_mudancas: mudancas, p_itens: itens }),
  )
}

/**
 * U102 "Mudar › Dia ou data": próximo banho nesta data; daí em diante, de N em N semanas nesse dia. No quinzenal, os dias
 * da quinzena antiga saem mesmo já mexidos (Tata 29/12). `mudancas` e `itens`: o que mais muda junto ("Outra coisa").
 */
export async function mudarProximoBanho(id: string, data: string, mudancas?: Partial<CamposPosicao>, itens?: Itens | null): Promise<string> {
  return ok<string>(await banco().rpc('mudar_proximo_banho', {
    p_recorrencia: id, p_data: data, ...(mudancas ? { p_mudancas: mudancas, p_itens: itens ?? null } : {}),
  }))
}

/**
 * Dados reais desde (empresa.dados_reais_desde; Thábata 16/12): a agenda fixa aceita "Nova posição" e "Encerrar"
 * a partir dessa data, mesmo já passada. Sem a data (ou erro): null = só de hoje em diante.
 */
export async function dadosReaisDesde(): Promise<string | null> {
  const r = await banco().from('empresa').select('dados_reais_desde').limit(1).maybeSingle()
  return (r.data as { dados_reais_desde: string | null } | null)?.dados_reais_desde ?? null
}

/** Sem visitas a partir da data; os dias que ninguém alterou saem do planejamento. */
export async function encerrarPosicao(id: string, aPartir: string): Promise<void> {
  ok(await banco().rpc('encerrar_recorrencia', { p_recorrencia: id, p_a_partir: aPartir }))
}

// ---------------------------------------------------------------- viagem do cliente (U62)
export async function listarViagens(clienteId: string): Promise<Viagem[]> {
  return ok<Viagem[]>(await banco().from('viagem_cliente').select('id, ida, volta, observacao')
    .eq('cliente_id', clienteId).order('ida'))
}

/** Anota a viagem e cancela os agendados do período. Devolve quantos foram cancelados. */
export async function registrarViagem(clienteId: string, ida: string, volta: string, observacao: string): Promise<number> {
  return ok<number>(await banco().rpc('registrar_viagem', {
    p_cliente: clienteId, p_ida: ida, p_volta: volta, p_observacao: observacao.trim() || null,
  }))
}

/** Datas dos agendados que a viagem vai cancelar (ida até a véspera da volta), para mostrar antes de anotar. */
export async function agendadosNaViagem(clienteId: string, ida: string, volta: string): Promise<string[]> {
  const linhas = ok<{ data: string }[]>(await banco().from('atendimento').select('data')
    .eq('cliente_id', clienteId).eq('situacao', 'agendado').gte('data', ida).lt('data', volta).order('data'))
  return linhas.map((l) => l.data)
}

/** Apaga a viagem e devolve os dias à agenda. Devolve quantos dias voltaram. */
export async function removerViagem(id: string): Promise<number> {
  return ok<number>(await banco().rpc('remover_viagem', { p_viagem: id }))
}

// ---------------------------------------------------------------- mensal sem dia fixo (U63)
/** `pets` = só esses pets são mensais (Tata 22/12); vazio = o cliente todo. */
export type Mensal = { id: string; inicio: string; ativo: boolean; vence: string | null; pets: { id: string; nome: string }[] }

/** O registro de mensal do cliente (ligado ou desligado), com a próxima vez; registro null = nunca foi mensal. */
export async function buscarMensal(clienteId: string): Promise<{ registro: Mensal | null }> {
  const m = ok<{ id: string; inicio: string; ativo: boolean; pets: { pet: { id: string; nome: string } | null }[] | null } | null>(
    await banco().from('cliente_mensal')
      .select('id, inicio, ativo, pets:cliente_mensal_pet!cliente_mensal_pet_cliente_mensal_id_fkey(pet:pet!cliente_mensal_pet_pet_id_fkey(id, nome))')
      .eq('cliente_id', clienteId).maybeSingle(),
  )
  if (!m) return { registro: null }
  const vence = m.ativo ? ok<string | null>(await banco().rpc('mensal_vence', { p_mensal: m.id })) : null
  const pets = (m.pets ?? []).flatMap((x) => (x.pet ? [x.pet] : []))
  return { registro: { id: m.id, inicio: m.inicio, ativo: m.ativo, vence, pets } }
}

/**
 * Passa a ser mensal sem dia fixo a partir de uma data (religa, se já foi). `petIds`: só esses pets (Tata 22/12: os
 * outros seguem na agenda fixa); vazio = o cliente todo.
 */
export async function ligarMensal(clienteId: string, inicio: string, petIds: string[] = []): Promise<void> {
  const m = ok<{ id: string }>(await banco().from('cliente_mensal')
    .upsert({ cliente_id: clienteId, inicio, ativo: true, pular_ate: null }, { onConflict: 'cliente_id' }).select('id').single())
  ok(await banco().from('cliente_mensal_pet').delete().eq('cliente_mensal_id', m.id))
  if (petIds.length) {
    ok(await banco().from('cliente_mensal_pet').insert(petIds.map((pet_id) => ({ cliente_mensal_id: m.id, pet_id }))))
  }
}

/** Pets do mensal (vazio = todos), para o encaixe já vir só com eles. */
export async function petsDoMensal(mensalId: string): Promise<string[]> {
  return ok<{ pet_id: string }[]>(await banco().from('cliente_mensal_pet').select('pet_id').eq('cliente_mensal_id', mensalId)).map((x) => x.pet_id)
}

export async function desligarMensal(id: string): Promise<void> {
  ok(await banco().from('cliente_mensal').update({ ativo: false }).eq('id', id))
}
