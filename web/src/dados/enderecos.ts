// U64: outros endereços do cliente (creche, casa de parente). Só o admin grava (RLS); a van lê o do dia dela.
import { rotulosUnidade, type TipoCondominio } from '../lib/condominio'
import type { EnderecoExtra, EnderecoExtraNovo } from '../lib/enderecoCliente'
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

/** Endereços ativos do cliente, por nome. */
export async function listarEnderecosExtras(clienteId: string): Promise<EnderecoExtra[]> {
  return ok(
    await banco()
      .from('endereco_cliente')
      .select('id, cliente_id, nome, condominio_id, torre, apto, cep, rua, numero, bairro, cidade, recado_equipe, ativo, ' +
        'condominio:condominio!endereco_cliente_condominio_id_fkey(nome, bairro)')
      .eq('cliente_id', clienteId)
      .eq('ativo', true)
      .order('nome'),
  ) as unknown as EnderecoExtra[]
}

/** Cria (sem id) ou altera o endereço. */
export async function salvarEnderecoExtra(e: EnderecoExtraNovo): Promise<void> {
  const { id, ...campos } = e
  const linha = {
    ...campos,
    nome: campos.nome.trim(),
    rua: campos.rua?.trim() || null,
    recado_equipe: campos.recado_equipe?.trim() || null,
  }
  if (id) ok(await banco().from('endereco_cliente').update(linha).eq('id', id))
  else ok(await banco().from('endereco_cliente').insert(linha))
}

/** "Remover": desativa (os dias que já usaram o endereço continuam mostrando onde foi). */
export async function removerEnderecoExtra(id: string): Promise<void> {
  ok(await banco().from('endereco_cliente').update({ ativo: false }).eq('id', id))
}

/** Endereço do cadastro do cliente, em uma linha ("Domo Home · T4 101" ou "Rua X, 12 · apto 4 · Centro"). */
export async function enderecoDoCadastro(clienteId: string): Promise<string | null> {
  type Linha = {
    torre: string | null; apto: string | null; rua: string | null; numero: string | null; bairro: string | null
    condominio: { nome: string; tipo: TipoCondominio | null } | null
  }
  const c = ok(await banco().from('cliente')
    .select('torre, apto, rua, numero, bairro, condominio:condominio!cliente_condominio_id_fkey(nome, tipo)')
    .eq('id', clienteId).maybeSingle()) as unknown as Linha | null
  if (!c) return null
  const texto = c.condominio
    ? [c.condominio.nome, [c.torre && `${rotulosUnidade(c.condominio.tipo).torre} ${c.torre}`,
        c.apto && `${rotulosUnidade(c.condominio.tipo).apto} ${c.apto}`].filter(Boolean).join(' ')]
    : [[c.rua, c.numero].filter(Boolean).join(', '), c.apto && `apto ${c.apto}`, c.bairro]
  return texto.filter(Boolean).join(' · ') || null
}
