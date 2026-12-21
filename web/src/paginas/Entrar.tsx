import { useState, type FormEvent } from 'react'
import { Navigate } from 'react-router'
import { useSessao } from '../auth/sessao'
import { rotaInicial } from '../lib/login'
import { NOME_PADRAO } from '../lib/empresa'
import { supabase } from '../lib/supabase'

// Antes do login vale o nome do build (VITE_NOME_EMPRESA): a primeira palavra normal, o resto em amarelo
const [inicioNome, ...restoPalavras] = NOME_PADRAO.split(' ')
const restoNome = restoPalavras.join(' ')

export default function Entrar() {
  const { usuario, entrar } = useSessao()
  const [nome, setNome] = useState('')
  const [senha, setSenha] = useState('')
  const [erro, setErro] = useState<string | null>(null)
  const [enviando, setEnviando] = useState(false)

  if (usuario) return <Navigate to={rotaInicial(usuario.perfil)} replace />

  async function enviar(e: FormEvent) {
    e.preventDefault()
    setEnviando(true)
    setErro(await entrar(nome, senha))
    setEnviando(false)
  }

  return (
    <main className="min-h-dvh bg-escuro flex items-center justify-center p-4">
      <form onSubmit={enviar} className="w-full max-w-sm bg-white rounded-2xl p-6 flex flex-col gap-4 text-escuro">
        <h1 className="text-3xl font-bold uppercase tracking-wide text-center">
          {inicioNome} <span className="text-amarelo-escuro">{restoNome}</span>
        </h1>
        {!supabase && (
          <p role="alert" className="bg-aviso rounded-xl p-3 text-sm">
            O sistema ainda não está ligado ao banco. Configure VITE_SUPABASE_URL e VITE_SUPABASE_ANON_KEY.
          </p>
        )}
        <label className="flex flex-col gap-1 font-semibold">
          Nome de acesso
          <input
            className="campo"
            value={nome}
            onChange={(e) => setNome(e.target.value)}
            autoCapitalize="characters"
            autoComplete="username"
            placeholder="VAN 01, admin…"
            required
          />
        </label>
        <label className="flex flex-col gap-1 font-semibold">
          Senha
          <input
            className="campo"
            type="password"
            value={senha}
            onChange={(e) => setSenha(e.target.value)}
            autoComplete="current-password"
            required
          />
        </label>
        {erro && (
          <p role="alert" className="text-erro font-semibold">
            {erro}
          </p>
        )}
        <button type="submit" className="botao-principal" disabled={enviando}>
          {enviando ? 'Entrando…' : 'Entrar'}
        </button>
      </form>
    </main>
  )
}
