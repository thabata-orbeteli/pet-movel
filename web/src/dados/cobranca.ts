import type { DiaCobranca, FaturaParaEnvio } from '../lib/cobranca'
import { mensagemErro } from '../lib/erros'
import { somarMeses } from '../lib/fechamento'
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
  total: number
  saldoAnterior: number
  token: string
  dias: DiaCobranca[]
}
export type DadosCobranca = { faturas: FaturaCobranca[]; chavePix: string }

type LinhaFatura = {
  id: string; cliente_id: string; mes: string; total: number; saldo_anterior: number; bloqueada: boolean
  enviada_em: string | null; reenviar: boolean; token: string
  cliente: { nome: string; contato: { nome: string; whatsapp: string; principal_paga: boolean }[] } | null
  pagamento: { valor: number; estornado_em: string | null }[]
}
type LinhaAtend = { data: string; cliente_id: string; ordem: number; itens: { feito: boolean | null; pet: { nome: string } | null; servico: { nome: string } | null }[] }

const pago = (f: LinhaFatura) => f.pagamento.filter((p) => !p.estornado_em).reduce((s, p) => s + Number(p.valor), 0)

/**
 * Faturas do mês para cobrar. Em aberto = saldo da fatura − pagamentos que entraram em faturas de meses
 * seguintes (os pagamentos quitam o mais antigo primeiro), o mesmo valor da página da fatura.
 */
export async function carregarCobranca(mes: string): Promise<DadosCobranca> {
  const b = banco()
  const [fs, at, em] = await Promise.all([
    b.from('fatura')
      .select('id, cliente_id, mes, total, saldo_anterior, bloqueada, enviada_em, reenviar, token, cliente!fatura_cliente_id_fkey(nome, contato!contato_cliente_id_fkey(nome, whatsapp, principal_paga)), pagamento!pagamento_fatura_id_fkey(valor, estornado_em)')
      .gte('mes', mes).range(0, 4999),
    b.from('atendimento').select('data, cliente_id, ordem, itens:atendimento_item!atendimento_item_atendimento_id_fkey(feito, pet!atendimento_item_pet_id_fkey(nome), servico!atendimento_item_servico_id_fkey(nome))')
      .eq('situacao', 'finalizado').gte('data', mes).lt('data', somarMeses(mes, 1)).order('data').order('ordem').range(0, 9999),
    b.from('empresa').select('chave_pix').limit(1).maybeSingle(),
  ])
  const linhas = ok(fs) as unknown as LinhaFatura[]
  const depois = new Map<string, number>()
  for (const f of linhas) if (f.mes > mes) depois.set(f.cliente_id, (depois.get(f.cliente_id) ?? 0) + pago(f))

  const dias = new Map<string, DiaCobranca[]>()
  for (const a of ok(at) as unknown as LinhaAtend[]) {
    const pets = new Map<string, string[]>()
    for (const i of a.itens) {
      if (i.feito === false || !i.pet || !i.servico) continue
      pets.set(i.pet.nome, [...(pets.get(i.pet.nome) ?? []), i.servico.nome])
    }
    if (pets.size === 0) continue
    const lista = dias.get(a.cliente_id) ?? []
    const mesmoDia = lista.find((d) => d.data === a.data)
    const novos = [...pets].map(([pet, servicos]) => ({ pet, servicos }))
    if (mesmoDia) mesmoDia.pets.push(...novos)
    else lista.push({ data: a.data, pets: novos })
    dias.set(a.cliente_id, lista)
  }

  const faturas = linhas.filter((f) => f.mes === mes).map((f): FaturaCobranca => {
    const principal = f.cliente?.contato.find((c) => c.principal_paga) ?? null
    const saldo = Number(f.saldo_anterior) + Number(f.total) - pago(f)
    return {
      id: f.id, clienteId: f.cliente_id, cliente: f.cliente?.nome ?? '', mes: f.mes,
      emAberto: Math.max(Math.round((saldo - (depois.get(f.cliente_id) ?? 0)) * 100) / 100, 0),
      bloqueada: f.bloqueada, enviada: !!f.enviada_em, reenviar: f.reenviar,
      pagador: principal ? { nome: principal.nome, whatsapp: principal.whatsapp } : null,
      total: Number(f.total), saldoAnterior: Number(f.saldo_anterior), token: f.token, dias: dias.get(f.cliente_id) ?? [],
    }
  })
  const empresa = ok(em) as { chave_pix: string | null } | null
  return { faturas, chavePix: empresa?.chave_pix ?? '' }
}

/** "Enviei": grava o total e o saldo anterior que foram no texto. */
export async function marcarEnviada(faturaId: string, total: number, saldoAnterior: number): Promise<void> {
  ok(await banco().rpc('marcar_enviada', { p_fatura: faturaId, p_total: total, p_saldo_anterior: saldoAnterior }))
}
