import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react'
import type { Session } from '@supabase/supabase-js'
import { apagarListas, liberarListas } from '../lib/fila'
import { supabase } from '../lib/supabase'
import { loginParaEmail, type Perfil } from '../lib/login'
import { definirEmpresa, type NomesEmpresa } from '../lib/empresa'

export type Usuario = { id: string; nome: string; login: string; perfil: Perfil; van_id: string | null; empresa_id?: string }

type Estado = {
  carregando: boolean
  sessao: Session | null
  usuario: Usuario | null
  entrar: (nome: string, senha: string) => Promise<string | null>
  sair: () => Promise<void>
}

const Contexto = createContext<Estado | null>(null)

/** `recusado`: o banco respondeu e não há acesso ativo (diferente de falha de rede, quando nada é apagado) */
async function buscarAcesso(id: string): Promise<{ usuario: Usuario | null; recusado: boolean }> {
  if (!supabase) return { usuario: null, recusado: false }
  const { data, error } = await supabase
    .from('usuario')
    .select('id, nome, login, perfil, van_id, empresa_id')
    .eq('id', id)
    .eq('ativo', true)
    .maybeSingle()
  return { usuario: (data as Usuario | null) ?? null, recusado: !error && !data }
}

// Nome da empresa (U40) depois do login; falha de rede mantém o que já estava guardado
async function atualizarEmpresa(): Promise<void> {
  if (!supabase) return
  try {
    const { data } = await supabase.from('empresa').select('nome, razao_social, nome_responsavel, modulos').limit(1).maybeSingle()
    if (data) definirEmpresa(data as NomesEmpresa)
  } catch { /* sem sinal */ }
}

// Último acesso confirmado pelo banco, para abrir o app sem sinal (R84). Só serve para mostrar as telas com o
// que já está guardado no celular: os dados continuam protegidos pelo banco. Sai ao sair ou com acesso recusado.
const CHAVE_USUARIO = 'pet-movel-usuario'
function lembrado(): Usuario | null {
  try {
    const u = JSON.parse(localStorage.getItem(CHAVE_USUARIO) ?? 'null') as Usuario | null
    return u && typeof u.id === 'string' && (u.perfil === 'van' || u.perfil === 'admin') ? u : null
  } catch {
    return null
  }
}
function lembrar(u: Usuario | null): void {
  if (u) void atualizarEmpresa()
  else definirEmpresa(null)
  try {
    if (u) localStorage.setItem(CHAVE_USUARIO, JSON.stringify(u))
    else localStorage.removeItem(CHAVE_USUARIO)
  } catch { /* sem armazenamento: só não abre sem sinal */ }
}
function temSessaoGuardada(): boolean {
  try {
    return localStorage.getItem('pet-movel-sessao') !== null
  } catch {
    return false
  }
}

/** Sem sinal: o último acesso confirmado, se for do mesmo login e a sessão ainda estiver guardada. */
function semSinal(id: string | null): Usuario | null {
  const u = lembrado()
  if (!u || !temSessaoGuardada()) return null
  return id === null || u.id === id ? u : null
}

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
  // Com acesso lembrado e sessão guardada, abre na hora (sem sinal a renovação do token leva ~25 s para desistir);
  // os eventos do supabase-js corrigem depois, e a recusa do banco continua limpando (R84)
  const [inicial] = useState(() => (supabase ? semSinal(null) : null))
  const [carregando, setCarregando] = useState(supabase !== null && inicial === null)
  const [sessao, setSessao] = useState<Session | null>(null)
  const [usuario, setUsuario] = useState<Usuario | null>(inicial)
  // só a resposta do evento mais recente vale (uma busca antiga que volta depois de "Sair" é ignorada)
  const geracao = useRef(0)

  useEffect(() => {
    if (!supabase) return
    const { data } = supabase.auth.onAuthStateChange((evento, nova) => {
      setSessao(nova)
      const minha = ++geracao.current
      // Fora do callback, para não travar o cliente do Supabase
      setTimeout(async () => {
        // Saiu de fato (SIGNED_OUT: sair, senha trocada, renovação recusada) ou o banco respondeu que o acesso não
        // existe: as listas guardadas saem do celular (R81). Sem sinal com o token vencido, o supabase-js manda
        // INITIAL_SESSION sem sessão mas a mantém guardada: nada é apagado (a lista do dia é para isso).
        const a = nova ? await buscarAcesso(nova.user.id) : { usuario: null, recusado: evento === 'SIGNED_OUT' }
        if (minha !== geracao.current) return
        if (a.recusado) {
          lembrar(null)
          await apagarListas().catch(() => undefined)
          setUsuario(null)
        } else if (a.usuario) {
          lembrar(a.usuario)
          liberarListas()
          setUsuario(a.usuario)
        } else {
          // sem sinal (busca falhou ou token vencido sem poder renovar): o último acesso confirmado
          setUsuario(semSinal(nova ? nova.user.id : null))
        }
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
    if (error) return mensagemLogin(error)
    const u = await buscarUsuario(data.user.id)
    if (!u) {
      await supabase.auth.signOut()
      return 'Este acesso está desativado.'
    }
    lembrar(u)
    liberarListas()
    setUsuario(u)
    return null
  }

  async function sair() {
    geracao.current++
    // 'local' tira a sessão do celular antes de qualquer rede: sem sinal também desloga
    await supabase?.auth.signOut({ scope: 'local' })
    lembrar(null)
    await apagarListas().catch(() => undefined)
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

/**
 * Mensagem do login: senha errada é uma coisa; não conseguir falar com o banco (sem internet, endereço ou chave do
 * Supabase errados no site) é outra, e diz o motivo para quem for consertar.
 */
export function mensagemLogin(error: { code?: string; status?: number; message?: string }): string {
  if (error.code === 'invalid_credentials' || /invalid login credentials/i.test(error.message ?? '')) {
    return 'Nome ou senha não conferem.'
  }
  if (error.code === 'user_banned') return 'Este acesso está desativado.'
  if (!error.status) return 'Sem conexão com o sistema. Confira a internet e tente de novo.'
  return `Não foi possível entrar (erro ${error.status}${error.message ? `: ${error.message}` : ''}). Avise a Thábata.`
}
