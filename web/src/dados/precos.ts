import { buscarTudo } from '../lib/paginar'
import { supabase } from '../lib/supabase'
import type { Porte } from '../lib/precos'
import { mensagemErro } from './clientes'

function banco() {
  if (!supabase) throw new Error('O sistema ainda não está ligado ao banco.')
  return supabase
}
function ok<T>(r: { data: T | null; error: { code?: string; message?: string } | null }): T {
  if (r.error) throw new Error(mensagemErro(r.error))
  return r.data as T
}

export type Servico = {
  id: string; nome: string; descricao: string | null; ordem: number; ativo: boolean
  /** U82: quanto o serviço soma na capacidade da van (o pet já conta 1) */
  peso_capacidade?: number | string | null
  /** U97: tempo médio em minutos (o banco calcula o peso na van dele) */
  tempo_min?: number | null
}
export type TabelaPreco = { id: string; nome: string; vigencia_inicio: string }
export type PrecoServico = { id: string; servico_id: string; especie_id: string; porte: Porte; valor: number }
export type TipoComissao = {
  id: string; nome: string; valor: number; servico_id: string | null; marcada_pela_equipe: boolean; ativo: boolean
}
export type Especie = { id: string; nome: string }
export type Raca = { id: string; especie_id: string; nome: string; porte_padrao: Porte | null; pelagem_padrao: string | null; ativa: boolean }
/** valor null = preço exclusivo encerrado a partir da data (volta a valer a tabela). */
export type PrecoRaca = { id: string; raca_id: string; servico_id: string; valor: number | null; vigencia_inicio: string }
/** U59: valor do preço próprio a partir de uma data */
export type VigenciaPreco = { id: string; valor: number; vigencia_inicio: string }
export type PrecoProprio = {
  id: string; servico_id: string; valor: number; cliente_id: string; pet_id: string | null
  /** 130002: primeiro dia em que vale (vazio = sempre) */
  desde?: string | null
  /** U59: valores a partir de uma data (reajuste dos preços próprios); antes da primeira vale `valor` */
  vigencias?: VigenciaPreco[]
  cliente: { nome: string }; pet: { nome: string } | null; servico: { nome: string }
}

export const listarServicos = async () =>
  ok<Servico[]>(await banco().from('servico').select('id, nome, descricao, ordem, ativo, peso_capacidade, tempo_min').order('ordem').order('nome'))
export const listarTabelas = async () =>
  ok<TabelaPreco[]>(await banco().from('tabela_preco').select('id, nome, vigencia_inicio').order('vigencia_inicio'))
export const listarEspecies = async () => ok<Especie[]>(await banco().from('especie').select('id, nome').order('nome'))
export const listarRacas = async () =>
  ok<Raca[]>(await banco().from('raca').select('id, especie_id, nome, porte_padrao, pelagem_padrao, ativa').order('nome'))
export const listarTiposComissao = async () =>
  ok<TipoComissao[]>(await banco().from('tipo_comissao').select('id, nome, valor, servico_id, marcada_pela_equipe, ativo').order('nome'))
export const listarPrecosRaca = async () =>
  ok<PrecoRaca[]>(
    await buscarTudo((de, ate) =>
      banco()
        .from('preco_raca')
        .select('id, raca_id, servico_id, valor, vigencia_inicio')
        .order('vigencia_inicio')
        .order('id')
        .range(de, ate),
    ),
  )
export const listarPrecosServico = async (tabelaId: string) =>
  ok<PrecoServico[]>(
    await banco().from('preco_servico').select('id, servico_id, especie_id, porte, valor').eq('tabela_preco_id', tabelaId),
  )

/** Grava (ou apaga, se vazio) um preço da tabela. */
export async function salvarPrecoServico(
  tabelaId: string, servicoId: string, especieId: string, porte: Porte, valor: number | null,
) {
  const chave = { tabela_preco_id: tabelaId, servico_id: servicoId, especie_id: especieId, porte }
  if (valor == null) {
    ok(await banco().from('preco_servico').delete().match(chave))
  } else {
    ok(await banco().from('preco_servico').upsert({ ...chave, valor }, { onConflict: 'tabela_preco_id,servico_id,especie_id,porte' }))
  }
}

/** Serviço novo, com comissão ligada opcional (mesmo nome do serviço). */
export async function criarServico(nome: string, descricao: string | null, comissao: number | null) {
  const s = ok<{ id: string; ordem: number }>(
    await banco().from('servico').insert({ nome, descricao, ordem: 99 }).select('id, ordem').single(),
  )
  if (comissao != null) {
    ok(await banco().from('tipo_comissao').insert({ nome, valor: comissao, servico_id: s.id }))
  }
  return s.id
}

export async function mudarServico(id: string, campos: Partial<Pick<Servico, 'nome' | 'descricao' | 'ativo'>> & { tempo_min?: number }) {
  ok(await banco().from('servico').update(campos).eq('id', id))
}

export async function mudarComissao(id: string, valor: number) {
  ok(await banco().from('tipo_comissao').update({ valor }).eq('id', id))
}

export async function mudarTipoComissao(id: string, campos: Partial<Pick<TipoComissao, 'valor' | 'ativo'>>) {
  ok(await banco().from('tipo_comissao').update(campos).eq('id', id))
}

/** Tipo de comissão novo. Sem serviço ligado, pode ser marcado pela equipe ao finalizar (como a G). */
export async function criarTipoComissao(
  nome: string, valor: number, servicoId: string | null, marcadaPelaEquipe: boolean,
) {
  ok(
    await banco().from('tipo_comissao').insert({
      nome, valor, servico_id: servicoId, marcada_pela_equipe: servicoId ? false : marcadaPelaEquipe,
    }),
  )
}

export async function mudarPorteRaca(id: string, porte: Porte | null) {
  ok(await banco().from('raca').update({ porte_padrao: porte }).eq('id', id))
}

export async function mudarPelagemRaca(id: string, pelagem: string | null) {
  ok(await banco().from('raca').update({ pelagem_padrao: pelagem }).eq('id', id))
}

export async function criarRaca(especieId: string, nome: string, porte: Porte | null, pelagem: string | null) {
  ok(await banco().from('raca').insert({ especie_id: especieId, nome, porte_padrao: porte, pelagem_padrao: pelagem }))
}

export async function salvarPrecoRaca(racaId: string, servicoId: string, valor: number | null, inicio: string) {
  ok(
    await banco()
      .from('preco_raca')
      .upsert({ raca_id: racaId, servico_id: servicoId, valor, vigencia_inicio: inicio }, { onConflict: 'raca_id,servico_id,vigencia_inicio' }),
  )
}

export async function apagarPrecoRaca(id: string) {
  ok(await banco().from('preco_raca').delete().eq('id', id))
}

/** U96: `precos` = preços dos pets que sobem junto (ids de preco_cliente); sem ele, todos (como antes). */
export async function criarReajuste(nome: string, inicio: string, percentual: number, precos?: string[]) {
  return ok<string>(await banco().rpc('criar_reajuste', {
    p_nome: nome, p_inicio: inicio, p_percentual: percentual, ...(precos ? { p_precos: precos } : {}),
  }))
}

export async function listarPrecosProprios(clienteId?: string) {
  return ok<PrecoProprio[]>(
    (await buscarTudo((de, ate) => {
      let q = banco()
        .from('preco_cliente')
        .select('id, servico_id, valor, desde, vigencias:preco_cliente_vigencia!preco_cliente_vigencia_preco_cliente_id_fkey(id, valor, vigencia_inicio), cliente_id, pet_id, cliente!preco_cliente_cliente_id_fkey(nome), pet!preco_cliente_pet_id_fkey(nome), servico!preco_cliente_servico_id_fkey(nome)')
      if (clienteId) q = q.eq('cliente_id', clienteId)
      return q.order('id').range(de, ate)
    })) as never,
  )
}

/**
 * Preço do pet a partir de um dia (130002, Thábata 16/12): o valor novo vale desse dia em diante; antes, o que já
 * valia. Mesmo valor que já vale no dia: nada muda. Valores marcados para depois (reajuste) continuam.
 */
export async function guardarPrecoPet(petId: string, servicoId: string, valor: number, desde: string) {
  ok(await banco().rpc('guardar_preco_pet', { p_pet: petId, p_servico: servicoId, p_valor: valor, p_desde: desde }))
}

/** U59: muda o valor de um preço próprio: o de uma vigência (id) ou, sem vigência, o valor inicial do preço. */
export async function mudarValorProprio(precoId: string, vigenciaId: string | null, valor: number) {
  ok(
    vigenciaId
      ? await banco().from('preco_cliente_vigencia').update({ valor }).eq('id', vigenciaId)
      : await banco().from('preco_cliente').update({ valor }).eq('id', precoId),
  )
}

/** U59: apaga um valor marcado para uma data futura. */
export async function apagarVigenciaProprio(id: string) {
  ok(await banco().from('preco_cliente_vigencia').delete().eq('id', id))
}

export type LinhaReajusteProprio = {
  preco_id: string; cliente_id: string; cliente: string; pet: string | null; servico: string; atual: number; novo: number
}

/** U57/U59: prévia (confirmar = false) ou reajuste dos preços próprios dos clientes escolhidos. */
export async function reajustarPrecosProprios(inicio: string, percentual: number, clientes: string[], confirmar: boolean) {
  return ok<LinhaReajusteProprio[]>(
    await banco().rpc('reajustar_precos_proprios', {
      p_inicio: inicio, p_percentual: percentual, p_clientes: clientes, p_confirmar: confirmar,
    }),
  )
}

export async function apagarPrecoProprio(id: string) {
  ok(await banco().from('preco_cliente').delete().eq('id', id))
}

/** Grava o valor digitado ao agendar como preço do pet a partir do dia (o banco ignora se for o mesmo de hoje). */
export async function guardarValoresDigitados(data: string, linhas: { pet: string | null; servico: string | null; valor?: number | null }[]) {
  for (const l of linhas) {
    if (!l.pet || !l.servico || l.valor == null || Number.isNaN(l.valor)) continue
    await guardarPrecoPet(l.pet, l.servico, l.valor, data)
  }
}
