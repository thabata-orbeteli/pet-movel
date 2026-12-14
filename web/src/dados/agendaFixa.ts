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
        'id, frequencia, quinzena, semana_do_mes, dia_semana, van_id, posicao, janela_inicio, janela_fim, ' +
          'vigencia_inicio, vigencia_fim, van!recorrencia_van_id_fkey(nome), itens:recorrencia_item!recorrencia_item_recorrencia_id_fkey(pet_id, servico_id, pet!recorrencia_item_pet_id_fkey(nome), servico!recorrencia_item_servico_id_fkey(nome))',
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

export async function trocarQuinzena(id: string, aPartir: string): Promise<string> {
  return ok<string>(await banco().rpc('trocar_quinzena', { p_recorrencia: id, p_a_partir: aPartir }))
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

/** Apaga a viagem e devolve os dias à agenda. Devolve quantos dias voltaram. */
export async function removerViagem(id: string): Promise<number> {
  return ok<number>(await banco().rpc('remover_viagem', { p_viagem: id }))
}
