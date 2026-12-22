import { mensagemErro } from '../lib/erros'
import { supabase } from '../lib/supabase'

/** U113: o que o "Hoje" do Painel precisa além das pendências da agenda e das contas. */
export type HojeExtra = {
  /** faturas do mês passado ainda sem envio (não bloqueadas) */
  cobrancas: number
  /** caixas de dias anteriores que o Carlos ainda não fechou */
  caixas: { van: string; data: string }[]
  /** pedidos da equipe em aberto (texto) */
  pedidos: string[]
}

function ok<T>(r: { data: T | null; error: { code?: string; message?: string } | null }): T {
  if (r.error) throw new Error(mensagemErro(r.error))
  return r.data as T
}

/** `hoje` = AAAA-MM-DD; o mês das cobranças é o anterior ao de hoje. */
export async function carregarHojeExtra(hoje: string): Promise<HojeExtra> {
  if (!supabase) throw new Error('O sistema ainda não está ligado ao banco.')
  const b = supabase
  const [a, m] = hoje.split('-').map(Number)
  const mesPassado = m === 1 ? `${a - 1}-12-01` : `${a}-${String(m - 1).padStart(2, '0')}-01`
  const [f, c, p, v] = await Promise.all([
    b.from('fatura').select('id', { count: 'exact', head: true }).eq('mes', mesPassado).is('enviada_em', null).eq('bloqueada', false),
    b.from('caixa_van').select('van_id, data').is('fechado_em', null).lt('data', hoje).order('data', { ascending: false }).limit(20),
    b.from('pedido_equipe').select('texto').is('resolvido_em', null).order('created_at').limit(20),
    b.from('van').select('id, nome'),
  ])
  if (f.error) throw new Error(mensagemErro(f.error))
  return {
    cobrancas: f.count ?? 0,
    caixas: ok<{ van_id: string; data: string }[]>(c).map((x) => ({
      van: ok<{ id: string; nome: string }[]>(v).find((y) => y.id === x.van_id)?.nome ?? 'Van', data: x.data })),
    pedidos: ok<{ texto: string }[]>(p).map((x) => x.texto),
  }
}
