import { mensagemErro } from '../lib/erros'
import { somarMeses } from '../lib/fechamento'
import { buscarTudo } from '../lib/paginar'
import type { AtendimentoParceiro, ContaCliente, ReceitaParceria, TipoParceiro } from '../lib/parcerias'
import { descreverCliente, type ClienteDia } from '../lib/planejamento'
import { supabase } from '../lib/supabase'

function banco() {
  if (!supabase) throw new Error('O sistema ainda não está ligado ao banco.')
  return supabase
}
function ok<T>(r: { data: T | null; error: { code?: string; message?: string } | null }): T {
  if (r.error) throw new Error(mensagemErro(r.error))
  return r.data as T
}

export type Parceiro = { id: string; nome: string; ativo: boolean; tipo: TipoParceiro
  /** sócio que recebe na conta pessoal o que o parceiro cobra; null = conta da empresa */
  recebe_socio_id?: string | null }

export async function listarParceiros(): Promise<Parceiro[]> {
  return ok(await banco().from('parceiro').select('id, nome, ativo, tipo, recebe_socio_id').order('nome')) as Parceiro[]
}

export async function criarParceiro(nome: string, tipo: TipoParceiro = 'comissao'): Promise<string> {
  return ok<{ id: string }>(await banco().from('parceiro').insert({ nome: nome.trim(), tipo }).select('id').single()).id
}

/** Parceiro e NF de uma receita avulsa (depois do salvar_lancamento). NF vazia = ainda não emitida. */
export async function definirReceitaParceria(lancamentoId: string, parceiroId: string | null, nf: string | null): Promise<void> {
  ok(await banco().rpc('definir_receita_parceria', { p_id: lancamentoId, p_parceiro: parceiroId, p_nf: nf }))
}

/** Receitas de parceria do ano do mês (pelo mês de referência), para o relatório. */
export async function carregarReceitasParcerias(mes: string): Promise<ReceitaParceria[]> {
  const ano = mes.slice(0, 4)
  type Linha = { id: string; data: string; mes: string; descricao: string | null; valor: number; nf: string | null; parceiro_id: string; parceiro: { nome: string } | null }
  const r = ok(await banco().from('lancamento_financeiro')
    .select('id, data, mes, descricao, valor, nf, parceiro_id, parceiro!lancamento_financeiro_parceiro_id_fkey(nome)')
    .eq('tipo', 'receita').not('parceiro_id', 'is', null).is('apagado_em', null)
    .gte('mes', `${ano}-01-01`).lt('mes', `${Number(ano) + 1}-01-01`).order('data')) as unknown as Linha[]
  return r.map((l) => ({
    id: l.id, data: l.data, mes: l.mes, parceiroId: l.parceiro_id, parceiro: l.parceiro?.nome ?? '', descricao: l.descricao,
    valor: Number(l.valor), nf: l.nf,
  }))
}

/** Clientes marcados como da parceria. `rotulo` = casa e nome, igual na Agenda (Tata 30/12). */
export async function listarClientesDoParceiro(parceiroId: string): Promise<{ id: string; nome: string; rotulo: string }[]> {
  type Linha = { cliente: ClienteDia | null }
  const r = ok(await banco().from('cliente_parceiro').select('cliente!cliente_parceiro_cliente_id_fkey(id, nome, torre, apto, rua, numero, bairro, cidade, empresa_nome, restricao_horario, condominio!cliente_condominio_id_fkey(id, nome, bairro, cidade, tipo, complexo))')
    .eq('parceiro_id', parceiroId)) as unknown as Linha[]
  return r.flatMap((l) => (l.cliente ? [{ id: l.cliente.id, nome: l.cliente.nome, rotulo: descreverCliente(l.cliente) }] : [])).sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'))
}

/** Quais clientes já são de algum parceiro (um parceiro por cliente). */
export async function clientesComParceiro(): Promise<Map<string, string>> {
  const r = ok(await buscarTudo((de, ate) => banco().from('cliente_parceiro').select('cliente_id, parceiro_id').order('id').range(de, ate)))
  return new Map((r as { cliente_id: string; parceiro_id: string }[]).map((l) => [l.cliente_id, l.parceiro_id]))
}

export async function marcarClienteDoParceiro(clienteId: string, parceiroId: string): Promise<void> {
  ok(await banco().from('cliente_parceiro').insert({ cliente_id: clienteId, parceiro_id: parceiroId }))
}

export async function desmarcarClienteDoParceiro(clienteId: string, parceiroId: string): Promise<void> {
  ok(await banco().from('cliente_parceiro').delete().eq('cliente_id', clienteId).eq('parceiro_id', parceiroId))
}

/** Atendimentos finalizados do mês, ajustes da fatura do mês e a conta (faturas até o mês e tudo que foi pago) dos clientes da lista. */
export async function carregarAtendimentosClientes(clientes: string[], mes: string): Promise<{
  atendimentos: AtendimentoParceiro[]; ajustes: Record<string, { motivo: string; valor: number }[]>; contas: Record<string, ContaCliente>
}> {
  if (!clientes.length) return { atendimentos: [], ajustes: {}, contas: {} }
  const b = banco()
  const [at, fa, todas] = await Promise.all([
    buscarTudo((de, ate) => b.from('atendimento').select('data, cliente_id, itens:atendimento_item!atendimento_item_atendimento_id_fkey(feito, pet!atendimento_item_pet_id_fkey(nome), servico!atendimento_item_servico_id_fkey(nome), valor:atendimento_item_valor!atendimento_item_valor_atendimento_item_id_fkey(valor))')
      .eq('situacao', 'finalizado').in('cliente_id', clientes).gte('data', mes).lt('data', somarMeses(mes, 1))
      .order('data').order('ordem').order('id').range(de, ate)),
    b.from('fatura').select('cliente_id, ajustes:fatura_ajuste!fatura_ajuste_fatura_id_fkey(motivo, valor, created_at)')
      .eq('mes', mes).in('cliente_id', clientes),
    buscarTudo((de, ate) => b.from('fatura').select('cliente_id, mes, total, pagamentos:pagamento!pagamento_fatura_id_fkey(valor, estornado_em)')
      .in('cliente_id', clientes).order('id').range(de, ate)),
  ])
  const contas: Record<string, ContaCliente> = {}
  for (const f of ok(todas) as unknown as { cliente_id: string; mes: string; total: number; pagamentos: { valor: number; estornado_em: string | null }[] }[]) {
    const c = (contas[f.cliente_id] ??= { faturas: [], pago: 0 })
    c.faturas.push({ mes: f.mes, total: Number(f.total) })
    c.pago += f.pagamentos.filter((p) => !p.estornado_em).reduce((s, p) => s + Number(p.valor), 0)
  }
  const ajustes: Record<string, { motivo: string; valor: number }[]> = {}
  for (const f of ok(fa) as unknown as { cliente_id: string; ajustes: { motivo: string; valor: number; created_at: string }[] }[]) {
    const lista = [...(f.ajustes ?? [])].sort((x, y) => x.created_at.localeCompare(y.created_at))
    if (lista.length) ajustes[f.cliente_id] = lista.map((a) => ({ motivo: a.motivo, valor: Number(a.valor) }))
  }
  return { atendimentos: ok(at) as unknown as AtendimentoParceiro[], ajustes, contas }
}

// ---------------------------------------------------------------- Equipe › Parceiros (Thábata 20/12)

export async function renomearParceiro(id: string, nome: string): Promise<void> {
  ok(await banco().from('parceiro').update({ nome: nome.trim() }).eq('id', id))
}

export async function mudarTipoParceiro(id: string, tipo: TipoParceiro): Promise<void> {
  // só o tipo Relatório de clientes deposita para sócio
  ok(await banco().from('parceiro').update(tipo === 'clientes' ? { tipo } : { tipo, recebe_socio_id: null }).eq('id', id))
}

/** Em que conta o parceiro deposita: na de um sócio (o total do relatório entra sozinho na retirada dele) ou na da empresa. */
export async function definirDepositoParceiro(id: string, socioId: string | null): Promise<void> {
  ok(await banco().from('parceiro').update({ recebe_socio_id: socioId }).eq('id', id))
}

export async function ativarParceiro(id: string, ativo: boolean): Promise<void> {
  ok(await banco().from('parceiro').update({ ativo }).eq('id', id))
}

/** Só apaga parceiro sem receita nem cliente; usado, o banco recusa e pede para desativar. */
export async function apagarParceiro(id: string): Promise<void> {
  ok(await banco().rpc('apagar_parceiro', { p_id: id }))
}

export type ProdutoCliente = {
  /** data e hora do lançamento (timestamptz) */
  id: string; data: string; clienteId: string; cliente: string; descricao: string; valor: number
  /** este é o estorno de outro produto */
  estornoDe: string | null
  /** já tem estorno */
  estornado: boolean
}

/** Produtos comprados para clientes, cobrados na fatura do mês (e os estornos). */
export async function listarProdutosCliente(mes: string): Promise<ProdutoCliente[]> {
  type Linha = { id: string; valor: number; motivo: string; created_at: string; estorno_de: string | null
    fatura: { mes: string; cliente: { id: string; nome: string } | null } | null }
  const r = ok(await banco().from('fatura_ajuste')
    .select('id, valor, motivo, created_at, estorno_de, fatura!fatura_ajuste_fatura_id_fkey!inner(mes, cliente!fatura_cliente_id_fkey(id, nome))')
    .eq('produto', true).eq('fatura.mes', mes).order('created_at').order('id')) as unknown as Linha[]
  const estornados = new Set(r.map((l) => l.estorno_de).filter(Boolean))
  return r.map((l) => ({
    id: l.id, data: l.created_at, clienteId: l.fatura?.cliente?.id ?? '', cliente: l.fatura?.cliente?.nome ?? '',
    descricao: l.motivo.replace(/^(Produto|Estorno): /, ''), valor: Number(l.valor), estornoDe: l.estorno_de, estornado: estornados.has(l.id),
  }))
}

export async function lancarProdutoCliente(clienteId: string, mes: string, valor: number, descricao: string): Promise<void> {
  ok(await banco().rpc('lancar_produto_cliente', { p_cliente: clienteId, p_mes: mes, p_valor: valor, p_descricao: descricao }))
}

export async function estornarProdutoCliente(id: string): Promise<void> {
  ok(await banco().rpc('estornar_produto_cliente', { p_ajuste: id }))
}
