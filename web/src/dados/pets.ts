import { supabase } from '../lib/supabase'
import type { Porte, RacaOpcao, Sexo } from '../lib/pets'
import { mensagemErro } from './clientes'

function banco() {
  if (!supabase) throw new Error('O sistema ainda não está ligado ao banco.')
  return supabase
}

export type Especie = { id: string; nome: string }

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
  /** U66: marcado à mão; com nascimento o app também calcula (lib/pets.ehIdoso) */
  idoso: boolean
  observacoes: string | null
  /** U49: anotação fixa da equipe (o Carlos edita ou apaga) */
  nota_equipe?: string | null
  ativo: boolean
  /** U98: só leitura aqui (o banco grava ao inativar pela inativarPet) */
  inativo_motivo?: string | null
  inativo_em?: string | null
}

export type PetCadastrado = Pet & { id: string }

export async function listarEspecies(): Promise<Especie[]> {
  const { data, error } = await banco().from('especie').select('id, nome').order('nome')
  if (error) throw new Error(mensagemErro(error))
  return data as Especie[]
}

export async function listarRacas(): Promise<RacaOpcao[]> {
  const { data, error } = await banco()
    .from('raca')
    .select('id, especie_id, nome, porte_padrao, pelagem_padrao')
    .eq('ativa', true)
    .order('nome')
  if (error) throw new Error(mensagemErro(error))
  return data as RacaOpcao[]
}

export async function listarPets(clienteId: string): Promise<PetCadastrado[]> {
  const { data, error } = await banco()
    .from('pet')
    .select('id, cliente_id, nome, especie_id, raca_id, sexo, porte, pelagem, nascimento, idoso, observacoes, nota_equipe, ativo, inativo_motivo, inativo_em')
    .eq('cliente_id', clienteId)
    .order('nome')
  if (error) throw new Error(mensagemErro(error))
  return data as PetCadastrado[]
}

/** Grava o pet (sem "G por padrão": a equipe marca o G na finalização; S04, D-115.1). */
export async function salvarPet(pet: Pet): Promise<string> {
  const { id, inativo_motivo: _m, inativo_em: _e, ...campos } = pet
  const consulta = id
    ? banco().from('pet').update(campos).eq('id', id).select('id').single()
    : banco().from('pet').insert(campos).select('id').single()
  const { data, error } = await consulta
  if (error) throw new Error(mensagemErro(error))
  return (data as { id: string }).id
}

/** Quanto passa do pet que sai para o que fica (Thábata 16/12, junto com o "Apagar pet" temporário). */
export async function previaJuntarPets(fica: string, sai: string): Promise<{ atendimentos: number; agenda_fixa: number; precos: number }> {
  const { data, error } = await banco().rpc('previa_juntar_pets', { p_fica: fica, p_sai: sai })
  if (error) throw new Error(mensagemErro(error))
  return data
}
/** Passa atendimentos, agenda fixa e preços do pet que sai para o que fica e apaga o que sai. */
export async function juntarPets(fica: string, sai: string): Promise<void> {
  const { error } = await banco().rpc('juntar_pets', { p_fica: fica, p_sai: sai })
  if (error) throw new Error(mensagemErro(error))
}

/** U98: prévia (confirmar = false) ou inativação do pet com o motivo; tira o pet dos agendamentos futuros e da agenda fixa. */
export async function inativarPet(petId: string, motivo: string | null, confirmar: boolean): Promise<{ agendamentos: number; cancelados: number; agenda_fixa: number }> {
  const { data, error } = await banco().rpc('inativar_pet', { p_pet: petId, p_motivo: motivo, p_confirmar: confirmar })
  if (error) throw new Error(mensagemErro(error))
  return (Array.isArray(data) ? data[0] : data) ?? { agendamentos: 0, cancelados: 0, agenda_fixa: 0 }
}
