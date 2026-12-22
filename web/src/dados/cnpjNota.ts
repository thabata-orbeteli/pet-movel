import { supabase } from '../lib/supabase'

export type CnpjNota = { cnpj: string; razao_social: string | null }
const CHAVE = 'cnpj-nota'

function guardado(): CnpjNota | null {
  try {
    const t = localStorage.getItem(CHAVE)
    return t ? (JSON.parse(t) as CnpjNota) : null
  } catch {
    return null
  }
}

/**
 * U109: CNPJ e razão social da empresa para a equipe pedir a nota no nome certo. A van só lê esses 2 campos aqui.
 * Fica guardado no celular (sem sinal, mostra o último). Sem CNPJ no cadastro = null (a faixa some).
 */
export async function carregarCnpjNota(): Promise<CnpjNota | null> {
  if (!supabase) return guardado()
  const { data, error } = await supabase.from('empresa').select('cnpj, razao_social').limit(1).maybeSingle()
  if (error) return guardado()
  const r = data as { cnpj: string | null; razao_social: string | null } | null
  const v = r?.cnpj?.trim() ? { cnpj: r.cnpj.trim(), razao_social: r.razao_social?.trim() || null } : null
  try {
    if (v) localStorage.setItem(CHAVE, JSON.stringify(v))
    else localStorage.removeItem(CHAVE)
  } catch {
    /* sem espaço no celular: segue sem guardar */
  }
  return v
}
