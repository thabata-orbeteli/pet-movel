import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Acao, Fila } from '../lib/fila'
import SairVan, { pendentesDoLogin } from './SairVan'

const sair = vi.fn(async () => {})
vi.mock('../auth/sessao', () => ({ useSessao: () => ({ usuario: { id: 'u1', nome: 'VAN 01', perfil: 'van' }, sair }) }))

const acao = (usuario?: string): Acao => ({ id: Math.random().toString(), funcao: 'f', args: {}, hora: '', seq: 0, tentativas: 0, proximaEm: 0, situacao: 'a_enviar', usuario })
const filaCom = (acoes: Acao[]) => ({ listar: async () => acoes }) as unknown as Fila

beforeEach(() => sair.mockClear())

describe('Sair do app da van', () => {
  it('pede confirmação antes de sair', async () => {
    render(<SairVan fila={filaCom([])} />)
    await userEvent.click(screen.getByRole('button', { name: 'Sair do app' }))
    expect(sair).not.toHaveBeenCalled()
    expect(screen.queryByText(/sem enviar/)).toBeNull()
    await userEvent.click(screen.getByRole('button', { name: 'Continuar no app' }))
    expect(sair).not.toHaveBeenCalled()
    await userEvent.click(screen.getByRole('button', { name: 'Sair do app' }))
    await userEvent.click(screen.getByRole('button', { name: 'Sair' }))
    expect(sair).toHaveBeenCalledOnce()
  })

  it('avisa quando há toques deste login ainda sem enviar', async () => {
    render(<SairVan fila={filaCom([acao('u1'), acao('u1'), acao('outro')])} />)
    await userEvent.click(screen.getByRole('button', { name: 'Sair do app' }))
    expect(await screen.findByText('Ainda há 2 toques sem enviar.')).toBeInTheDocument()
    expect(screen.getByText(/VAN 01 entrar de novo/)).toBeInTheDocument()
  })

  it('conta só as ações deste login (as sem login também contam)', () => {
    expect(pendentesDoLogin([acao('u1'), acao(undefined), acao('u2')], 'u1')).toBe(2)
  })
})
