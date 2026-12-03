import { supabase } from '../lib/supabase'
import { mensagemErro } from '../lib/erros'
import type { LinhaLog, NomesHistorico } from '../lib/historico'

function banco() {
  if (!supabase) throw new Error('O sistema ainda não está ligado ao banco.')
  return supabase
}

export const TAMANHO_HISTORICO = 100

type Resposta<T> = { data: T | null; error: { code?: string; message?: string } | null }
function ok<T>(r: Resposta<T>): T {
  if (r.error) throw new Error(mensagemErro(r.error))
  return r.data as T
}

type Nomeado = { id: string; nome: string }

/** Filtro `or` do PostgREST: tudo que diz respeito ao cliente (inclusive registros já apagados). */
export function filtroHistorico(clienteId: string, idsAtuais: string[]): string {
  const filhas = '(contato,pet,preco_cliente)'
  const partes = [
    `and(tabela.eq.cliente,registro_id.eq.${clienteId})`,
    `and(tabela.in.${filhas},valor_novo->>cliente_id.eq.${clienteId})`,
    `and(tabela.in.${filhas},valor_antigo->>cliente_id.eq.${clienteId})`,
  ]
  if (idsAtuais.length) partes.push(`and(tabela.in.${filhas},registro_id.in.(${idsAtuais.join(',')}))`)
  return partes.join(',')
}

/** Ids de contatos, pets e preços próprios atuais do cliente (as linhas de UPDATE só trazem o campo). */
export async function idsDoCliente(clienteId: string): Promise<string[]> {
  const b = banco()
  const [contatos, pets, precos] = await Promise.all([
    b.from('contato').select('id').eq('cliente_id', clienteId),
    b.from('pet').select('id').eq('cliente_id', clienteId),
    b.from('preco_cliente').select('id').eq('cliente_id', clienteId),
  ])
  return [...ok<{ id: string }[]>(contatos), ...ok<{ id: string }[]>(pets), ...ok<{ id: string }[]>(precos)].map((r) => r.id)
}

/** Uma página (100) do registro de alterações, da mais recente para a mais antiga. `de` = quantas já foram lidas. */
export async function buscarLogCliente(clienteId: string, idsAtuais: string[], de: number): Promise<LinhaLog[]> {
  return ok<LinhaLog[]>(
    await banco()
      .from('log_alteracao')
      .select('id, tabela, registro_id, operacao, campo, valor_antigo, valor_novo, usuario_id, quando')
      .or(filtroHistorico(clienteId, idsAtuais))
      .order('quando', { ascending: false })
      .order('id', { ascending: false })
      .range(de, de + TAMANHO_HISTORICO - 1),
  )
}

/** Nomes de autores e de cadastros citados no log (contatos, pets, serviços, raças, espécies, condomínios, comissões). */
export async function buscarNomesHistorico(clienteId: string): Promise<NomesHistorico> {
  const b = banco()
  const [usuarios, contatos, pets, servicos, racas, especies, condominios, tipos] = await Promise.all([
    b.from('usuario').select('id, nome'),
    b.from('contato').select('id, nome').eq('cliente_id', clienteId),
    b.from('pet').select('id, nome').eq('cliente_id', clienteId),
    b.from('servico').select('id, nome'),
    b.from('raca').select('id, nome'),
    b.from('especie').select('id, nome'),
    b.from('condominio').select('id, nome'),
    b.from('tipo_comissao').select('id, nome'),
  ])
  const autores = new Map(ok<Nomeado[]>(usuarios).map((u) => [u.id, u.nome]))
  const cadastros = new Map<string, string>()
  for (const r of [contatos, pets, servicos, racas, especies, condominios, tipos]) {
    for (const x of ok<Nomeado[]>(r)) cadastros.set(x.id, x.nome)
  }
  return { autores, cadastros }
}
