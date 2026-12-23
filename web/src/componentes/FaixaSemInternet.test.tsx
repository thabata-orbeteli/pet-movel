import { act, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { vigiarFetch } from '../lib/conexao'
import { EVENTO_NOVIDADE } from '../lib/useAtualizar'
import FaixaSemInternet from './FaixaSemInternet'

const rede = vi.fn()
const pedir = vigiarFetch('http://banco', 'chave', rede as unknown as typeof fetch)
const ok = () => new Response('{}')

afterEach(async () => { rede.mockResolvedValue(ok()); await pedir('http://banco/x'); vi.useRealTimers() })

describe('faixa Sem internet (Thábata 23/12)', () => {
  it('sinal fraco: pedido que falha mostra; confere sozinha, some quando volta e as telas recarregam', async () => {
    vi.useFakeTimers()
    const recarregou = vi.fn()
    window.addEventListener(EVENTO_NOVIDADE, recarregou)
    render(<FaixaSemInternet />)
    expect(screen.queryByRole('status')).not.toBeInTheDocument()
    rede.mockRejectedValue(new TypeError('Failed to fetch'))
    await act(async () => { await pedir('http://banco/x').catch(() => undefined) })
    expect(screen.getByRole('status')).toHaveTextContent('Sem internet. A tela pode estar desatualizada e nada será salvo até ela voltar.')
    await act(async () => { await vi.advanceTimersByTimeAsync(15_000) })
    expect(screen.getByRole('status')).toBeInTheDocument()
    expect(recarregou).not.toHaveBeenCalled()
    rede.mockResolvedValue(ok())
    await act(async () => { await vi.advanceTimersByTimeAsync(15_000) })
    expect(screen.queryByRole('status')).not.toBeInTheDocument()
    expect(recarregou).toHaveBeenCalledTimes(1)
    window.removeEventListener(EVENTO_NOVIDADE, recarregou)
  })
  it('pedido cancelado pela tela e erro do banco não são queda', async () => {
    render(<FaixaSemInternet />)
    rede.mockRejectedValue(new DOMException('cancelado', 'AbortError'))
    await act(async () => { await pedir('http://banco/x').catch(() => undefined) })
    rede.mockResolvedValue(new Response('{}', { status: 500 }))
    await act(async () => { await pedir('http://banco/x') })
    expect(screen.queryByRole('status')).not.toBeInTheDocument()
  })
  it('celular sem rede: aparece na hora', () => {
    render(<FaixaSemInternet />)
    act(() => { window.dispatchEvent(new Event('offline')) })
    expect(screen.getByRole('status')).toBeInTheDocument()
  })
})
