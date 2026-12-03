import { mensagemErro } from '../lib/erros'
import { supabase } from '../lib/supabase'
import type { CaixaVan, Movimento } from '../lib/caixa'

function banco() {
  if (!supabase) throw new Error('O sistema ainda não está ligado ao banco.')
  return supabase
}
function ok<T>(r: { data: T | null; error: { code?: string; message?: string } | null }): T {
  if (r.error) throw new Error(mensagemErro(r.error))
  return r.data as T
}

export type Opcao = { id: string; nome: string }
export type DadosCaixa = {
  caixa: CaixaVan | null
  movimentos: Movimento[]
  categorias: Opcao[]
  /** clientes atendidos hoje pela van (os que a van enxerga) */
  clientes: Opcao[]
  equipe: Opcao[]
  /** atendimento de hoje → cliente (para o "Recebi" que vem da lista do dia) */
  clienteDoAtendimento: Record<string, string>
}

type MovBanco = {
  id: string; tipo: Movimento['tipo']; valor: number; hora_celular: string; descricao: string | null
  recebimento_de: 'avulso' | 'fatura' | null; prestador_id: string | null; foto: string | null
  categoria: { nome: string } | null; cliente: { nome: string } | null
}

/** Caixa de hoje da van, movimentos e listas para os formulários. Nenhum preço de serviço. */
export async function carregarCaixa(vanId: string, data: string): Promise<DadosCaixa> {
  const b = banco()
  const [cx, cat, at, eq] = await Promise.all([
    b.from('caixa_van').select('id, data, saldo_inicial, fechado_em').eq('van_id', vanId).eq('data', data).maybeSingle(),
    b.from('categoria_gasto').select('id, nome').eq('ativa', true).order('ordem').order('nome'),
    b.from('atendimento').select('id, cliente(id, nome)').eq('van_id', vanId).eq('data', data),
    b.from('v_prestador_equipe').select('id, nome').order('nome'),
  ])
  const caixa = ok<CaixaVan | null>(cx)
  const equipe = ok<Opcao[]>(eq)
  let movimentos: Movimento[] = []
  if (caixa) {
    const mv = ok(await b.from('movimento_caixa')
      .select('id, tipo, valor, hora_celular, descricao, recebimento_de, prestador_id, foto, categoria:categoria_gasto(nome), cliente(nome)')
      .eq('caixa_van_id', caixa.id).order('hora_celular')) as unknown as MovBanco[]
    movimentos = mv.map((m) => ({
      id: m.id, tipo: m.tipo, valor: Number(m.valor), hora: m.hora_celular,
      descricao: m.tipo === 'gasto'
        ? [m.categoria?.nome ?? 'Gasto', m.descricao, m.foto ? 'foto do cupom' : null].filter(Boolean).join(' · ')
        : m.tipo === 'recebimento'
          ? `Recebi · ${m.recebimento_de === 'fatura' ? 'fatura' : 'pagamento do dia'} · ${m.cliente?.nome ?? ''}`
          : `Vale · ${equipe.find((e) => e.id === m.prestador_id)?.nome ?? ''} · desconta no sábado`,
    }))
  }
  const clientes = new Map<string, string>()
  const clienteDoAtendimento: Record<string, string> = {}
  for (const a of ok(at) as unknown as { id: string; cliente: Opcao | null }[]) {
    if (!a.cliente) continue
    clientes.set(a.cliente.id, a.cliente.nome)
    clienteDoAtendimento[a.id] = a.cliente.id
  }
  return {
    caixa: caixa ? { ...caixa, saldo_inicial: Number(caixa.saldo_inicial) } : null,
    movimentos,
    categorias: ok<Opcao[]>(cat),
    clientes: [...clientes].map(([id, nome]) => ({ id, nome })).sort((x, y) => x.nome.localeCompare(y.nome, 'pt-BR')),
    equipe,
    clienteDoAtendimento,
  }
}

export function assinarCaixa(vanId: string, aoMudar: () => void): () => void {
  if (!supabase) return () => {}
  const s = supabase
  const canal = s.channel(`caixa-${vanId}`)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'caixa_van', filter: `van_id=eq.${vanId}` }, aoMudar)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'movimento_caixa' }, aoMudar)
    .subscribe()
  return () => void s.removeChannel(canal)
}
