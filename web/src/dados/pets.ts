import { supabase } from '../lib/supabase'
import type { Porte, RacaOpcao, Sexo } from '../lib/pets'
import { mensagemErro } from './clientes'

function banco() {
  if (!supabase) throw new Error('O sistema ainda não está ligado ao banco.')
  return supabase
}

export type Especie = { id: string; nome: string }
export type TipoComissaoOpcao = { id: string; nome: string }

export type Pet = {
  id?: string
  cliente_id: string
  nome: string
  especie_id: string
  raca_id: string | null
  sexo: Sexo | null
  porte: Porte
  pelagem: string | null
  nascimento: string | null
  observacoes: string | null
  ativo: boolean
}

export type PetComComissoes = Pet & { id: string; tipos_comissao_ids: string[] }

export async function listarEspecies(): Promise<Especie[]> {
  const { data, error } = await banco().from('especie').select('id, nome').order('nome')
  if (error) throw new Error(mensagemErro(error))
  return data as Especie[]
}

export async function listarRacas(): Promise<RacaOpcao[]> {
  const { data, error } = await banco()
    .from('raca')
    .select('id, especie_id, nome, porte_padrao')
    .eq('ativa', true)
    .order('nome')
  if (error) throw new Error(mensagemErro(error))
  return data as RacaOpcao[]
}

/** Só id e nome: o valor da comissão nunca sai daqui. */
export async function listarTiposComissao(): Promise<TipoComissaoOpcao[]> {
  const { data, error } = await banco().from('tipo_comissao').select('id, nome').eq('ativo', true).eq('marcada_pela_equipe', true).order('nome')
  if (error) throw new Error(mensagemErro(error))
  return data as TipoComissaoOpcao[]
}

export async function listarPets(clienteId: string): Promise<PetComComissoes[]> {
  const { data, error } = await banco()
    .from('pet')
    .select(
      `id, cliente_id, nome, especie_id, raca_id, sexo, porte, pelagem, nascimento, observacoes, ativo,
       pet_comissao_padrao!pet_comissao_padrao_pet_id_fkey(tipo_comissao_id)`,
    )
    .eq('cliente_id', clienteId)
    .order('nome')
  if (error) throw new Error(mensagemErro(error))
  type Linha = Pet & { id: string; pet_comissao_padrao: { tipo_comissao_id: string }[] }
  return (data as unknown as Linha[]).map(({ pet_comissao_padrao, ...pet }) => ({
    ...pet,
    tipos_comissao_ids: pet_comissao_padrao.map((c) => c.tipo_comissao_id),
  }))
}

/** Grava o pet e deixa as comissões padrão exatamente como em `tiposComissaoIds`. */
export async function salvarPet(pet: Pet, tiposComissaoIds: string[]): Promise<string> {
  const { id, ...campos } = pet
  const consulta = id
    ? banco().from('pet').update(campos).eq('id', id).select('id').single()
    : banco().from('pet').insert(campos).select('id').single()
  const { data, error } = await consulta
  if (error) throw new Error(mensagemErro(error))
  const petId = (data as { id: string }).id

  const { data: atuais, error: e2 } = await banco()
    .from('pet_comissao_padrao')
    .select('tipo_comissao_id')
    .eq('pet_id', petId)
  if (e2) throw new Error(mensagemErro(e2))
  const tiposAtuais = (atuais as { tipo_comissao_id: string }[]).map((c) => c.tipo_comissao_id)
  const queridos = [...new Set(tiposComissaoIds)]

  const sair = tiposAtuais.filter((t) => !queridos.includes(t))
  if (sair.length) {
    const { error: e3 } = await banco().from('pet_comissao_padrao').delete().eq('pet_id', petId).in('tipo_comissao_id', sair)
    if (e3) throw new Error(mensagemErro(e3))
  }
  const entrar = queridos.filter((t) => !tiposAtuais.includes(t))
  if (entrar.length) {
    const { error: e4 } = await banco()
      .from('pet_comissao_padrao')
      .insert(entrar.map((tipo_comissao_id) => ({ pet_id: petId, tipo_comissao_id })))
    if (e4) throw new Error(mensagemErro(e4))
  }
  return petId
}
