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
})
