import type { DiaCobranca, FaturaParaEnvio } from '../lib/cobranca'
import { mensagemErro } from '../lib/erros'
import { somarMeses } from '../lib/fechamento'
import { buscarTudo } from '../lib/paginar'
import { supabase } from '../lib/supabase'

function banco() {
  if (!supabase) throw new Error('O sistema ainda não está ligado ao banco.')
  return supabase
}
function ok<T>(r: { data: T | null; error: { code?: string; message?: string } | null }): T {
  if (r.error) throw new Error(mensagemErro(r.error))
  return r.data as T
}

export type FaturaCobranca = FaturaParaEnvio & {
  /** como chamar o cliente (ex.: Dona Lola); vazio = primeiro nome de quem paga (Thábata 16/12) */
  tratamento?: string | null
  total: number
  saldoAnterior: number
  token: string
  dias: DiaCobranca[]
  ajustes: { motivo: string; valor: number }[]
}
export type DadosCobranca = { faturas: FaturaCobranca[]; chavePix: string }

type LinhaFatura = {
  id: string; cliente_id: string; mes: string; total: number; saldo_anterior: number; bloqueada: boolean; sem_preco: number
  enviada_em: string | null; reenviar: boolean; token: string
  ajustes: { motivo: string; valor: number; created_at: string }[]
  cliente: { nome: string; tratamento?: string | null; contato: { nome: string; whatsapp: string; email: string | null; principal_paga: boolean }[]
    cliente_parceiro?: { parceiro: { nome: string } | null } | { parceiro: { nome: string } | null }[] | null } | null
}
type LinhaAtend = { data: string; cliente_id: string; ordem: number; itens: { feito: boolean | null; pet: { nome: string } | null; servico: { nome: string } | null; valor: { valor: number | null } | null }[] }

/**
 * Faturas do mês para cobrar. Em aberto pela dívida acumulada, calculado no banco (`em_aberto_faturas`, R49),
 * o mesmo valor da página da fatura. Faturas e atendimentos em páginas de 1000 (R50): o Supabase corta calado.
 */
/** `clienteId` (opcional): só as faturas e atendimentos desse cliente ("Cobrar agora" da ficha, Thábata 19/12). */
export async function carregarCobranca(mes: string, clienteId?: string): Promise<DadosCobranca> {
  const b = banco()
  const [fs, at, em] = await Promise.all([
    buscarTudo((de, ate) => {
      let q = b.from('fatura')
      .select('id, cliente_id, mes, total, saldo_anterior, bloqueada, sem_preco, enviada_em, reenviar, token, ajustes:fatura_ajuste!fatura_ajuste_fatura_id_fkey(motivo, valor, created_at), cliente!fatura_cliente_id_fkey(nome, tratamento, contato!contato_cliente_id_fkey(nome, whatsapp, email, principal_paga), cliente_parceiro!cliente_parceiro_cliente_id_fkey(parceiro!cliente_parceiro_parceiro_id_fkey(nome)))')
      .eq('mes', mes)
      if (clienteId) q = q.eq('cliente_id', clienteId)
      return q.order('id').range(de, ate)
    }),
    buscarTudo((de, ate) => {
      let q = b.from('atendimento').select('data, cliente_id, ordem, itens:atendimento_item!atendimento_item_atendimento_id_fkey(feito, pet!atendimento_item_pet_id_fkey(nome), servico!atendimento_item_servico_id_fkey(nome), valor:atendimento_item_valor!atendimento_item_valor_atendimento_item_id_fkey(valor))')
      .eq('situacao', 'finalizado').gte('data', mes).lt('data', somarMeses(mes, 1))
      if (clienteId) q = q.eq('cliente_id', clienteId)
      return q.order('data').order('ordem').order('id').range(de, ate)
    }),
    b.from('empresa').select('chave_pix').limit(1).maybeSingle(),
  ])
  const linhas = ok(fs) as unknown as LinhaFatura[]
  const emAberto = linhas.length
    ? ok(await b.rpc('em_aberto_faturas', { p_faturas: linhas.map((f) => f.id) })) as Record<string, number>
    : {}

  const dias = new Map<string, DiaCobranca[]>()
  for (const a of ok(at) as unknown as LinhaAtend[]) {
    const pets = new Map<string, { servicos: string[]; centavos: number | null }>()
    for (const i of a.itens) {
      if (i.feito === false || !i.pet || !i.servico) continue
      const p = pets.get(i.pet.nome) ?? { servicos: [], centavos: 0 }
      const v = i.valor?.valor
      p.servicos.push(i.servico.nome)
      // sem preço gravado: o pet fica "a confirmar"
      p.centavos = p.centavos === null || v === null || v === undefined ? null : p.centavos + Math.round(Number(v) * 100)
      pets.set(i.pet.nome, p)
    }
    if (pets.size === 0) continue
    const lista = dias.get(a.cliente_id) ?? []
    const mesmoDia = lista.find((d) => d.data === a.data)
    const novos = [...pets].map(([pet, p]) => ({ pet, servicos: p.servicos, valor: p.centavos === null ? null : p.centavos / 100 }))
    if (mesmoDia) mesmoDia.pets.push(...novos)
    else lista.push({ data: a.data, pets: novos })
    dias.set(a.cliente_id, lista)
  }

  const faturas = linhas.map((f): FaturaCobranca => {
    const principal = f.cliente?.contato.find((c) => c.principal_paga) ?? null
    const cp = f.cliente?.cliente_parceiro
    const parceiro = (Array.isArray(cp) ? cp[0] : cp)?.parceiro?.nome ?? null
    return {
      id: f.id, clienteId: f.cliente_id, cliente: f.cliente?.nome ?? '', tratamento: f.cliente?.tratamento ?? null, mes: f.mes,
      emAberto: Math.max(Math.round(Number(emAberto[f.id] ?? 0) * 100) / 100, 0),
      bloqueada: f.bloqueada, semPreco: Number(f.sem_preco ?? 0), enviada: !!f.enviada_em, reenviar: f.reenviar,
      pagador: principal ? { nome: principal.nome, whatsapp: principal.whatsapp, email: principal.email ?? null } : null, parceiro,
      total: Number(f.total), saldoAnterior: Number(f.saldo_anterior), token: f.token, dias: dias.get(f.cliente_id) ?? [],
      ajustes: [...(f.ajustes ?? [])].sort((a, b2) => a.created_at.localeCompare(b2.created_at))
        .map((a) => ({ motivo: a.motivo, valor: Number(a.valor) })),
    }
  })
  const empresa = ok(em) as { chave_pix: string | null } | null
  return { faturas, chavePix: empresa?.chave_pix ?? '' }
}

/** "Enviei": grava o total e o saldo anterior que foram no texto. */
export async function marcarEnviada(faturaId: string, total: number, saldoAnterior: number): Promise<void> {
  ok(await banco().rpc('marcar_enviada', { p_fatura: faturaId, p_total: total, p_saldo_anterior: saldoAnterior }))
}
