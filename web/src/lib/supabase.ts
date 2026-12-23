import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import { vigiarFetch } from './conexao'

/** Endereço do projeto como o Supabase quer: sem espaços, sem "/rest/v1" e sem barra no fim (engano comum ao colar). */
export function limparUrl(u: string | undefined): string | undefined {
  const l = u?.trim().replace(/\/+$/, '').replace(/\/(rest|auth)\/v1$/i, '').replace(/\/+$/, '')
  return l || undefined
}

const url = limparUrl(import.meta.env.VITE_SUPABASE_URL as string | undefined)
const chave = (import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined)?.trim() || undefined

// Sessão persistente: o celular da van fica logado (localStorage, renovação automática do token).
export const supabase: SupabaseClient | null =
  url && chave
    ? createClient(url, chave, {
        auth: { persistSession: true, autoRefreshToken: true, storageKey: 'pet-movel-sessao' },
        global: { fetch: vigiarFetch(url, chave) }, // faixa "Sem internet" do admin
      })
    : null
