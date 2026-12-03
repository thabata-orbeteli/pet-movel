import { createContext, useContext, useEffect, useState, type ReactNode } from 'react'
import type { Session } from '@supabase/supabase-js'
import { supabase } from '../lib/supabase'
import { loginParaEmail, type Perfil } from '../lib/login'

export type Usuario = { id: string; nome: string; login: string; perfil: Perfil; van_id: string | null; empresa_id?: string }

type Estado = {
  carregando: boolean
  sessao: Session | null
  usuario: Usuario | null
  entrar: (nome: string, senha: string) => Promise<string | null>
  sair: () => Promise<void>
}

const Contexto = createContext<Estado | null>(null)

async function buscarUsuario(id: string): Promise<Usuario | null> {
  if (!supabase) return null
  const { data } = await supabase
    .from('usuario')
    .select('id, nome, login, perfil, van_id, empresa_id')
    .eq('id', id)
    .eq('ativo', true)
    .maybeSingle()
  return (data as Usuario | null) ?? null
}

export function ProvedorSessao({ children }: { children: ReactNode }) {
  const [carregando, setCarregando] = useState(supabase !== null)
  const [sessao, setSessao] = useState<Session | null>(null)
  const [usuario, setUsuario] = useState<Usuario | null>(null)

  useEffect(() => {
    if (!supabase) return
    const { data } = supabase.auth.onAuthStateChange((_evento, nova) => {
      setSessao(nova)
      // Fora do callback, para não travar o cliente do Supabase
      setTimeout(async () => {
        setUsuario(nova ? await buscarUsuario(nova.user.id) : null)
        setCarregando(false)
      }, 0)
    })
    return () => data.subscription.unsubscribe()
  }, [])

  async function entrar(nome: string, senha: string): Promise<string | null> {
    if (!supabase) return 'O sistema ainda não está configurado.'
    const email = loginParaEmail(nome)
    if (!email) return 'Digite o nome de acesso.'
    const { data, error } = await supabase.auth.signInWithPassword({ email, password: senha })
    if (error) return 'Nome ou senha não conferem.'
    const u = await buscarUsuario(data.user.id)
    if (!u) {
      await supabase.auth.signOut()
      return 'Este acesso está desativado.'
    }
    setUsuario(u)
    return null
  }

  async function sair() {
    await supabase?.auth.signOut()
    setUsuario(null)
  }

  return (
    <Contexto.Provider value={{ carregando, sessao, usuario, entrar, sair }}>{children}</Contexto.Provider>
  )
}

export function useSessao(): Estado {
  const c = useContext(Contexto)
  if (!c) throw new Error('useSessao fora do ProvedorSessao')
  return c
}
