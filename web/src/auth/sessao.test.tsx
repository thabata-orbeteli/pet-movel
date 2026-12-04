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
import { ProvedorSessao } from './sessao'

beforeEach(() => { fila.apagarListas.mockClear(); resposta.evento = ['INITIAL_SESSION', { user: { id: 'u1' } }] })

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
})
