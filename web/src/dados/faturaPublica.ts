import { supabase } from '../lib/supabase'

export type ServicoPublico = { pet: string; servico: string; valor: number | null }
export type FaturaPublica = {
  encontrada: true
  nome: string | null
  mes: string
  atendimentos: { data: string; servicos: ServicoPublico[] }[]
  /** ajustes à mão na fatura (S09); versões antigas do banco não mandam */
  ajustes?: { motivo: string; valor: number }[]
  saldo_anterior: number
  total: number
  pago: number
  em_aberto: number
  substituida: string | null
  em_conferencia: boolean
  a_conferir: boolean
  empresa: {
    nome: string; razao_social: string | null; cnpj: string | null; chave_pix: string | null
    pix_nome: string | null; pix_cidade: string | null; whatsapp: string | null; email: string | null; site: string | null
  }
}

/** Página pública: só pelo token. Vai por POST (padrão do rpc), para o token não ficar nos logs da API. */
export async function carregarFaturaPublica(token: string): Promise<FaturaPublica | null> {
  if (!supabase) throw new Error('O sistema ainda não está ligado ao banco.')
  const r = await supabase.rpc('fatura_publica', { p_token: token })
  if (r.error) throw new Error('Não foi possível abrir a fatura agora. Tente de novo em instantes.')
  const d = r.data as { encontrada: boolean } | null
  return d && d.encontrada ? (d as FaturaPublica) : null
}
