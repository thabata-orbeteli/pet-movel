import { rotulosUnidade, type TipoCondominio } from '../lib/condominio'
import type { ClienteSemCondominio } from '../lib/predios'
import { buscarTudo } from '../lib/paginar'
import { frequenciaDoCliente } from '../lib/frequencia'
import type { FrequenciaFixa } from '../lib/encaixe'
import { supabase } from '../lib/supabase'
import { mensagemErro } from '../lib/erros'
import type { Contato, QuemE } from '../lib/contatos'
import type { EnderecoCliente } from '../lib/areas'
import { nfParaGravar, type NotaFiscalCliente } from '../lib/notaFiscal'

function banco() {
  if (!supabase) throw new Error('O sistema ainda não está ligado ao banco.')
  return supabase
}

export { mensagemErro }

// ---------------------------------------------------------------- condomínios
export type Condominio = {
  id: string
  nome: string
  cep: string | null
  rua: string | null
  numero: string | null
  bairro: string | null
  cidade: string | null
  /** Só agrupa os relatórios (ex.: Domo). Nulo = sem complexo. */
  complexo: string | null
  /** U54: prédios (padrão) ou casas; muda rótulos e paradas. */
  tipo: TipoCondominio
  completar_endereco: boolean
}

export async function listarCondominios(): Promise<Condominio[]> {
  const { data, error } = await buscarTudo((de, ate) =>
    banco()
      .from('condominio')
      .select('id, nome, cep, rua, numero, bairro, cidade, complexo, tipo, completar_endereco')
      .order('nome')
      .order('id')
      .range(de, ate),
  )
  if (error) throw new Error(mensagemErro(error))
  return data as Condominio[]
}

export async function salvarCondominio(c: Omit<Condominio, 'id' | 'completar_endereco'> & { id?: string }) {
  const { id, ...campos } = c
  const consulta = id
    ? banco().from('condominio').update(campos).eq('id', id).select('id').single()
    : banco().from('condominio').insert(campos).select('id').single()
  const { data, error } = await consulta
  if (error) throw new Error(mensagemErro(error, 'endereco'))
  return (data as { id: string }).id
}

// ---------------------------------------------------------------- clientes
export type FormaCobranca = 'plano' | 'na_hora'

export type ClienteResumo = {
  id: string
  nome: string
  torre: string | null
  apto: string | null
  bairro: string | null
  rua?: string | null
  numero?: string | null
  ativo: boolean
  completar_endereco: boolean
  /** true quando o cliente não tem nenhum contato cadastrado (veio da migração). */
  sem_contato: boolean
  condominio: { nome: string; bairro: string | null; tipo?: TipoCondominio | null } | null
  /** nomes dos pets (a busca acha o cliente pelo pet; Thábata 16/12) */
  pets?: { nome: string }[] | null
}

export async function listarClientes(): Promise<ClienteResumo[]> {
  const { data, error } = await buscarTudo((de, ate) =>
    banco()
      .from('cliente')
      .select('id, nome, torre, apto, bairro, rua, numero, ativo, completar_endereco, condominio!cliente_condominio_id_fkey(nome, bairro, tipo), contato!contato_cliente_id_fkey(count), pets:pet!pet_cliente_id_fkey(nome)')
      .order('nome')
      .order('id')
      .range(de, ate),
  )
  if (error) throw new Error(mensagemErro(error))
  return (data as unknown as (Omit<ClienteResumo, 'sem_contato'> & { contato: { count: number }[] | null })[]).map(
    ({ contato, ...c }) => ({ ...c, sem_contato: (contato?.[0]?.count ?? 0) === 0 }),
  )
}

/**
 * Tata 22/12: frequência de cada cliente para o filtro da lista (agenda fixa que vale hoje ou começa depois;
 * sem agenda fixa, "Mensal, sem dia fixo" quando está na lista de mensais). Só leitura.
 */
export async function listarFrequenciasClientes(hoje: string): Promise<Map<string, string>> {
  const [r, m] = await Promise.all([
    buscarTudo((de, ate) => banco().from('recorrencia').select('cliente_id, frequencia, intervalo_semanas')
      .or(`vigencia_fim.is.null,vigencia_fim.gt.${hoje}`).order('id').range(de, ate)),
    buscarTudo((de, ate) => banco().from('cliente_mensal').select('cliente_id').eq('ativo', true).order('id').range(de, ate)),
  ])
  if (r.error) throw new Error(mensagemErro(r.error))
  if (m.error) throw new Error(mensagemErro(m.error))
  const porCliente = new Map<string, { frequencia: FrequenciaFixa; intervalo_semanas: number | null }[]>()
  for (const x of (r.data ?? []) as { cliente_id: string; frequencia: FrequenciaFixa; intervalo_semanas: number | null }[]) {
    porCliente.set(x.cliente_id, [...(porCliente.get(x.cliente_id) ?? []), x])
  }
  const mensais = new Set(((m.data ?? []) as { cliente_id: string }[]).map((x) => x.cliente_id))
  const saida = new Map<string, string>()
  for (const id of new Set([...porCliente.keys(), ...mensais])) {
    const f = frequenciaDoCliente(porCliente.get(id) ?? [], mensais.has(id))
    if (f) saida.set(id, f)
  }
  return saida
}

export type Cliente = {
  id?: string
  nome: string
  condominio_id: string | null
  torre: string | null
  apto: string | null
  cep: string | null
  rua: string | null
  numero: string | null
  bairro: string | null
  cidade: string | null
  /** U20: endereço comercial (pet que fica numa empresa); nulo em casa e condomínio */
  empresa_nome?: string | null
  restricao_horario: string | null
  recado_equipe: string | null
  /** U48: "Demora para descer" (sem uso desde 19/12: o "Pode mandar descer" saiu da van; coluna mantida) */
  demora_descer?: boolean
  forma_cobranca: FormaCobranca
  cliente_desde: string | null
  ativo: boolean
  /** Só leitura: o banco liga e desliga sozinho (migrado sem CEP). */
  completar_endereco?: boolean
}

type ContatoBanco = Omit<Contato, 'chave'> & { id: string; quem_e: QuemE | null }

export async function buscarCliente(id: string): Promise<{ cliente: Cliente; contatos: Contato[] }> {
  const { data, error } = await banco()
    .from('cliente')
    .select(
      `id, nome, condominio_id, torre, apto, cep, rua, numero, bairro, cidade, empresa_nome, restricao_horario,
       recado_equipe, demora_descer, forma_cobranca, cliente_desde, ativo, completar_endereco,
       contato!contato_cliente_id_fkey(id, nome, whatsapp, email, quem_e, paga, agenda, leva_busca, principal_paga, principal_agenda, principal_leva_busca, created_at)`,
    )
    .eq('id', id)
    .single()
  if (error) throw new Error(mensagemErro(error))
  const { contato, ...cliente } = data as Cliente & { contato: (ContatoBanco & { created_at: string })[] }
  const contatos = [...contato]
    .sort((a, b) => a.created_at.localeCompare(b.created_at))
    .map(({ created_at: _ignorado, ...c }) => ({ ...c, chave: c.id }))
  return { cliente, contatos }
}

export async function salvarCliente(cliente: Cliente, contatos: Contato[]): Promise<string> {
  const lista = contatos.map(({ chave: _chave, ...c }) => c)
  // a marca é do banco, não vai na gravação
  const { completar_endereco: _marca, ...campos } = cliente
  const { data, error } = await banco().rpc('salvar_cliente', { p_cliente: campos, p_contatos: lista })
  if (error) throw new Error(mensagemErro(error, 'endereco'))
  // U48: a marca não passa pelo salvar_cliente (gravada à parte, só quando a tela tem o campo)
  if (cliente.demora_descer !== undefined) {
    const r = await banco().from('cliente').update({ demora_descer: cliente.demora_descer }).eq('id', data as string)
    if (r.error) throw new Error(mensagemErro(r.error))
  }
  return data as string
}

/** "Cond. Bosque · Torre 1, apto 12 · Centro" (em condomínio de casas, "Quadra 1, casa 12", U99) ou o bairro da casa. */
export function descreverLocal(c: Pick<ClienteResumo, 'torre' | 'apto' | 'bairro' | 'condominio'>): string {
  if (c.condominio) {
    const r = rotulosUnidade(c.condominio.tipo)
    const unidade = [c.torre && `${r.torre} ${c.torre}`, c.apto && `${r.apto.toLowerCase()} ${c.apto}`].filter(Boolean).join(', ')
    return [c.condominio.nome, unidade, c.condominio.bairro].filter(Boolean).join(' · ')
  }
  return [c.bairro ?? 'Casa', c.apto && `apto ${c.apto}`].filter(Boolean).join(' · ')
}

/** Endereço de cada cliente ativo (do condomínio ou da casa), para a lista de bairros atendidos (U19). */
export async function listarEnderecosClientes(): Promise<EnderecoCliente[]> {
  type Linha = { id: string; bairro: string | null; cidade: string | null; cep: string | null
    condominio: { bairro: string | null; cidade: string | null; cep: string | null } | null }
  const { data, error } = await buscarTudo((de, ate) =>
    banco()
      .from('cliente')
      .select('id, bairro, cidade, cep, condominio!cliente_condominio_id_fkey(bairro, cidade, cep)')
      .eq('ativo', true)
      .order('id')
      .range(de, ate),
  )
  if (error) throw new Error(mensagemErro(error))
  return (data as unknown as Linha[]).map((c) => c.condominio
    ? { id: c.id, bairro: c.condominio.bairro, cidade: c.condominio.cidade, cep: c.condominio.cep }
    : { id: c.id, bairro: c.bairro, cidade: c.cidade, cep: c.cep })
}

// ---------------------------------------------------------------- bairros cadastrados à mão (U53)
export type BairroAtendido = { id: string; bairro: string; cidade: string; cep: string | null }

export async function listarBairrosAtendidos(): Promise<BairroAtendido[]> {
  const { data, error } = await banco().from('bairro_atendido').select('id, bairro, cidade, cep').order('bairro').order('id')
  if (error) throw new Error(mensagemErro(error))
  return data as BairroAtendido[]
}

export async function cadastrarBairroAtendido(b: Omit<BairroAtendido, 'id'>) {
  const { error } = await banco().from('bairro_atendido').insert(b)
  if (error) throw new Error(error.code === '23505' ? 'Esse bairro já está cadastrado.' : mensagemErro(error))
}

export async function removerBairroAtendido(id: string) {
  const { error } = await banco().from('bairro_atendido').delete().eq('id', id)
  if (error) throw new Error(mensagemErro(error))
}

// ---------------------------------------------------------------- nota fiscal do cliente (U60, só o admin)
/** Cadastro de NF do cliente; null = sem linha (não emite). */
export async function buscarNfCliente(clienteId: string): Promise<NotaFiscalCliente | null> {
  const { data, error } = await banco()
    .from('cliente_nf').select('emite_nf, nf_documento, nf_nome').eq('cliente_id', clienteId).maybeSingle()
  if (error) throw new Error(mensagemErro(error))
  return data as NotaFiscalCliente | null
}

/** Grava (upsert por cliente). Cliente que não emite e nunca teve linha não ganha linha vazia. */
export async function salvarNfCliente(clienteId: string, nf: NotaFiscalCliente, jaTinha: boolean) {
  const campos = nfParaGravar(nf)
  if (!jaTinha && !campos.emite_nf && !campos.nf_documento && !campos.nf_nome) return
  const { error } = await banco().from('cliente_nf').upsert({ cliente_id: clienteId, ...campos }, { onConflict: 'cliente_id' })
  if (error) throw new Error(mensagemErro(error))
}

// ---------------------------------------------------------------- U65: prédio sem condomínio
/** Clientes ativos de casa (sem condomínio e sem empresa) com o endereço, para achar prédios sem condomínio. */
export async function listarClientesSemCondominio(): Promise<ClienteSemCondominio[]> {
  const { data, error } = await buscarTudo((de, ate) =>
    banco()
      .from('cliente')
      .select('id, nome, cep, rua, numero, bairro, cidade')
      .eq('ativo', true)
      .is('condominio_id', null)
      .is('empresa_nome', null)
      .order('nome')
      .order('id')
      .range(de, ate),
  )
  if (error) throw new Error(mensagemErro(error))
  return data as ClienteSemCondominio[]
}

export async function listarPrediosIgnorados(): Promise<string[]> {
  const { data, error } = await buscarTudo((de, ate) =>
    banco().from('predio_ignorado').select('chave').order('chave').range(de, ate),
  )
  if (error) throw new Error(mensagemErro(error))
  return (data as { chave: string }[]).map((l) => l.chave)
}

/** "Ignorar": grava todas as chaves do endereço (o aviso não volta). */
export async function ignorarPredio(chaves: string[]) {
  const { error } = await banco()
    .from('predio_ignorado')
    .upsert(chaves.map((chave) => ({ chave })), { onConflict: 'empresa_id,chave', ignoreDuplicates: true })
  if (error) throw new Error(mensagemErro(error))
}

/** Liga os clientes a um condomínio que já existe ou cria um novo com o nome (endereço vem dos clientes). */
export async function cadastrarPredio(clientes: string[], destino: { condominioId: string } | { nome: string }) {
  const { data, error } = await banco().rpc('cadastrar_predio', {
    p_clientes: clientes,
    p_condominio: 'condominioId' in destino ? destino.condominioId : null,
    p_nome: 'nome' in destino ? destino.nome : null,
  })
  if (error) throw new Error(mensagemErro(error))
  return data as string
}

// ---------------------------------------------------------------- repetidos (0192, Thábata 16/12)

export type ClienteParecido = { id: string; nome: string; motivo: string }

/** Clientes que parecem o mesmo de um cadastro novo (mesmo nome e unidade/endereço, ou mesmo WhatsApp). */
export async function clientesParecidos(c: {
  nome: string; condominio_id: string | null; torre: string | null; apto: string | null; rua: string | null; numero: string | null
}, whatsapps: string[]): Promise<ClienteParecido[]> {
  const { data, error } = await banco().rpc('clientes_parecidos', {
    p_nome: c.nome, p_condominio: c.condominio_id, p_torre: c.torre, p_apto: c.apto, p_rua: c.rua, p_numero: c.numero,
    p_whatsapps: whatsapps,
  })
  if (error) throw new Error(mensagemErro(error))
  return (data ?? []) as ClienteParecido[]
}

/** Junta o cliente repetido (sai) no que fica: pets, contatos, agenda, atendimentos, preços, faturas. */
export async function juntarClientes(fica: string, sai: string): Promise<void> {
  const { error } = await banco().rpc('juntar_clientes', { p_fica: fica, p_sai: sai })
  if (error) throw new Error(mensagemErro(error))
}

/** Quanto o cliente deve (pela fatura mais recente, que acumula os meses antes; negativo = crédito) e quantos serviços finalizados estão sem preço. Só o admin. */
export async function emAbertoCliente(clienteId: string): Promise<{ faturaId: string; mes: string; valor: number; semPreco: number } | null> {
  const b = banco()
  const { data, error } = await b.from('fatura').select('id, mes, sem_preco').eq('cliente_id', clienteId).order('mes', { ascending: false })
  if (error) throw new Error(mensagemErro(error))
  const faturas = (data ?? []) as { id: string; mes: string; sem_preco: number | null }[]
  const f = faturas[0]
  if (!f) return null
  const r = await b.rpc('em_aberto_faturas', { p_faturas: [f.id] })
  if (r.error) throw new Error(mensagemErro(r.error))
  const valor = Number((r.data as Record<string, number> | null)?.[f.id] ?? 0)
  // o serviço sem preço pode ser de um mês antes do da última fatura
  const semPreco = faturas.reduce((s, x) => s + Number(x.sem_preco ?? 0), 0)
  return { faturaId: f.id, mes: f.mes, valor: Math.round(valor * 100) / 100, semPreco }
}

/** Cobrança antecipada (0195): fatura do mês em andamento só com o que já foi feito. Devolve o id da fatura. */
export async function anteciparFatura(clienteId: string): Promise<string> {
  const { data, error } = await banco().rpc('antecipar_fatura', { p_cliente: clienteId })
  if (error) throw new Error(mensagemErro(error))
  return data as string
}

// ---------------------------------------------------------------- "Baixar todos os cadastros" (19/12)
/** Tudo o que existe hoje (clientes, endereços, contatos, pets, agenda fixa, agendamentos dos próximos 60 dias). Só admin. */
export async function exportarCadastros(): Promise<import('../lib/exportarCadastros').Exportacao> {
  const { data, error } = await banco().rpc('exportar_cadastros')
  if (error) throw new Error(mensagemErro(error))
  return data as import('../lib/exportarCadastros').Exportacao
}

// ---------------------------------------------------------------- observações da equipe (Tata 19/12)
/** Observação do Carlos sobre o cliente (fica para sempre; a van vê no card de todo atendimento). */
export async function lerObservacaoCliente(clienteId: string): Promise<string | null> {
  const { data, error } = await banco().from('cliente').select('recado_equipe').eq('id', clienteId).single()
  if (error) throw new Error(mensagemErro(error))
  return (data as { recado_equipe: string | null }).recado_equipe
}

export async function salvarObservacaoCliente(clienteId: string, texto: string | null): Promise<void> {
  const { error } = await banco().from('cliente').update({ recado_equipe: texto }).eq('id', clienteId)
  if (error) throw new Error(mensagemErro(error))
}

export type ObservacaoEquipe = { id: string; data: string; origem: 'recado' | 'pet'; texto: string; pet: { nome: string } | null }

/** Histórico das observações da van (recado da finalização e anotação no pet), do mais novo ao mais antigo. */
export async function listarObservacoesEquipe(clienteId: string, desde?: string, ate?: string): Promise<ObservacaoEquipe[]> {
  let q = banco().from('observacao_equipe').select('id, data, origem, texto, pet:pet!observacao_equipe_pet_id_fkey(nome)')
    .eq('cliente_id', clienteId)
  if (desde) q = q.gte('data', desde)
  if (ate) q = q.lte('data', ate)
  const { data, error } = await q.order('data', { ascending: false }).order('created_at', { ascending: false }).limit(500)
  if (error) throw new Error(mensagemErro(error))
  return (data ?? []) as unknown as ObservacaoEquipe[]
}
