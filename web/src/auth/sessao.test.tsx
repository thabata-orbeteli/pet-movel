import { render, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const resposta = vi.hoisted(() => ({ atual: { data: null as unknown, error: null as unknown }, evento: ['INITIAL_SESSION', { user: { id: 'u1' } }] as [string, unknown] }))
const fila = vi.hoisted(() => ({ apagarListas: vi.fn(async () => undefined), liberarListas: vi.fn() }))
vi.mock('../lib/fila', () => fila)
vi.mock('../lib/supabase', () => {
  const consulta = { select: () => consulta, eq: () => consulta, maybeSingle: async () => resposta.atual }
  return {
    supabase: {
      from: () => consulta,
      auth: {
        onAuthStateChange: (cb: (e: string, s: unknown) => void) => {
          cb(...resposta.evento)
          return { data: { subscription: { unsubscribe: () => undefined } } }
        },
        signOut: async () => ({}),
      },
    },
  }
})
import { ProvedorSessao, useSessao } from './sessao'

function Quem() {
  const { usuario, carregando } = useSessao()
  return <p>{carregando ? 'carregando' : usuario ? `logado ${usuario.nome}` : 'sem login'}</p>
}

beforeEach(() => { localStorage.clear(); fila.apagarListas.mockClear(); resposta.evento = ['INITIAL_SESSION', { user: { id: 'u1' } }] })

describe('listas do celular e o acesso (R81)', () => {
  it('acesso recusado pelo banco (desativado): apaga as listas guardadas', async () => {
    resposta.atual = { data: null, error: null }
    render(<ProvedorSessao><p>x</p></ProvedorSessao>)
    await waitFor(() => expect(fila.apagarListas).toHaveBeenCalled())
  })
  it('sem sinal (erro de rede): não apaga nada', async () => {
    resposta.atual = { data: null, error: { message: 'Failed to fetch' } }
    render(<ProvedorSessao><p>x</p></ProvedorSessao>)
    await new Promise((r) => setTimeout(r, 20))
    expect(fila.apagarListas).not.toHaveBeenCalled()
  })
  it('sem sinal com o token vencido (INITIAL_SESSION sem sessão): não apaga', async () => {
    resposta.evento = ['INITIAL_SESSION', null]
    render(<ProvedorSessao><p>x</p></ProvedorSessao>)
    await new Promise((r) => setTimeout(r, 20))
    expect(fila.apagarListas).not.toHaveBeenCalled()
  })
  it('saiu de fato (SIGNED_OUT): apaga', async () => {
    resposta.evento = ['SIGNED_OUT', null]
    render(<ProvedorSessao><p>x</p></ProvedorSessao>)
    await waitFor(() => expect(fila.apagarListas).toHaveBeenCalled())
  })
  it('acesso ativo: não apaga', async () => {
    resposta.atual = { data: { id: 'u1', nome: 'VAN 01', login: 'VAN 01', perfil: 'van', van_id: 'v1' }, error: null }
    render(<ProvedorSessao><p>x</p></ProvedorSessao>)
    await new Promise((r) => setTimeout(r, 20))
    expect(fila.apagarListas).not.toHaveBeenCalled()
  })

  it('R84: sem sinal abre com o último acesso confirmado (mesmo login, sessão guardada)', async () => {
    localStorage.setItem('pet-movel-usuario', JSON.stringify({ id: 'u1', nome: 'VAN 01', login: 'VAN 01', perfil: 'van', van_id: 'v1' }))
    localStorage.setItem('pet-movel-sessao', '{}')
    resposta.atual = { data: null, error: { message: 'Failed to fetch' } }
    const { findByText } = render(<ProvedorSessao><Quem /></ProvedorSessao>)
    expect(await findByText('logado VAN 01')).toBeInTheDocument()
  })
  it('R84: sem sinal e token vencido (INITIAL_SESSION sem sessão) também abre', async () => {
    localStorage.setItem('pet-movel-usuario', JSON.stringify({ id: 'u1', nome: 'VAN 01', login: 'VAN 01', perfil: 'van', van_id: 'v1' }))
    localStorage.setItem('pet-movel-sessao', '{}')
    resposta.evento = ['INITIAL_SESSION', null]
    const { findByText } = render(<ProvedorSessao><Quem /></ProvedorSessao>)
    expect(await findByText('logado VAN 01')).toBeInTheDocument()
  })
  it('R84: acesso recusado pelo banco vai para entrar e esquece o acesso', async () => {
    localStorage.setItem('pet-movel-usuario', JSON.stringify({ id: 'u1', nome: 'VAN 01', login: 'VAN 01', perfil: 'van', van_id: 'v1' }))
    localStorage.setItem('pet-movel-sessao', '{}')
    resposta.atual = { data: null, error: null }
    const { findByText } = render(<ProvedorSessao><Quem /></ProvedorSessao>)
    expect(await findByText('sem login')).toBeInTheDocument()
    expect(localStorage.getItem('pet-movel-usuario')).toBeNull()
  })
  it('R84: sem sessão guardada não abre com o acesso lembrado', async () => {
    localStorage.setItem('pet-movel-usuario', JSON.stringify({ id: 'u1', nome: 'VAN 01', login: 'VAN 01', perfil: 'van', van_id: 'v1' }))
    resposta.evento = ['INITIAL_SESSION', null]
    const { findByText } = render(<ProvedorSessao><Quem /></ProvedorSessao>)
    expect(await findByText('sem login')).toBeInTheDocument()
  })

  it('R84: com acesso lembrado e sessão guardada abre na hora, sem esperar o supabase', async () => {
    localStorage.setItem('pet-movel-usuario', JSON.stringify({ id: 'u1', nome: 'VAN 01', login: 'VAN 01', perfil: 'van', van_id: 'v1' }))
    localStorage.setItem('pet-movel-sessao', '{}')
    resposta.atual = { data: null, error: { message: 'Failed to fetch' } }
    const { getByText } = render(<ProvedorSessao><Quem /></ProvedorSessao>)
    expect(getByText('logado VAN 01')).toBeInTheDocument()
  })
})
