import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import * as dados from '../dados/planejamento'
import AvisosDoAssunto from './AvisosDoAssunto'

vi.mock('../dados/planejamento')
const d = vi.mocked(dados)

describe('avisos dentro da tela do assunto (Tata 19/12)', () => {
  beforeEach(() => {
    vi.resetAllMocks()
    d.listarAvisos.mockResolvedValue([
      { id: '1', tipo: 'conta_vence', texto: 'Luz vence hoje', data: null, created_at: '', link: '/admin/despesas?aba=a-pagar' },
      { id: '2', tipo: 'multa_vence', texto: 'Multa da Van 1', data: null, created_at: '' },
      { id: '3', tipo: 'avisar_carlos', texto: 'Van 1 pediu', data: null, created_at: '' },
    ])
    d.marcarAvisoVisto.mockResolvedValue()
  })

  it('mostra só os avisos do assunto e "Marcar como visto" tira da tela', async () => {
    const u = userEvent.setup()
    render(<MemoryRouter><AvisosDoAssunto assunto="contas" /></MemoryRouter>)
    expect(await screen.findByText('Luz vence hoje')).toBeInTheDocument()
    expect(screen.queryByText(/Multa|pediu/)).not.toBeInTheDocument()
    await u.click(screen.getByRole('button', { name: 'Marcar como visto' }))
    expect(d.marcarAvisoVisto).toHaveBeenCalledWith('1')
    await waitFor(() => expect(screen.queryByRole('region', { name: 'Avisos desta tela' })).not.toBeInTheDocument())
  })

  it('sem aviso do assunto não mostra nada', async () => {
    render(<MemoryRouter><AvisosDoAssunto assunto="ponto" /></MemoryRouter>)
    await waitFor(() => expect(d.listarAvisos).toHaveBeenCalled())
    expect(screen.queryByRole('region', { name: 'Avisos desta tela' })).not.toBeInTheDocument()
  })

  it('vários avisos do mesmo tipo viram uma linha, com o link do dia mais antigo; a lista abre no toque', async () => {
    const u = userEvent.setup()
    d.listarAvisos.mockResolvedValue([
      { id: '1', tipo: 'sem_preco', texto: 'Ana sem preço', data: '2026-12-22', created_at: '' },
      { id: '2', tipo: 'sem_preco', texto: 'Bia sem preço', data: '2026-12-21', created_at: '' },
    ])
    render(<MemoryRouter><AvisosDoAssunto assunto="cobranca" /></MemoryRouter>)
    expect(await screen.findByText('2 atendimentos sem preço · 21/12 a 22/12')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Pôr preço' })).toHaveAttribute('href', '/admin?dia=2026-12-21')
    expect(screen.queryByText('Ana sem preço')).not.toBeInTheDocument()
    await u.click(screen.getByRole('button', { name: /Ver a lista/ }))
    expect(screen.getByText('Ana sem preço')).toBeInTheDocument()
  })
})
