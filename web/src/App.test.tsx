import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { describe, expect, it } from 'vitest'
import { ProvedorSessao } from './auth/sessao'
import { Rotas } from './App'

describe('rotas', () => {
  it('sem login, qualquer rota protegida leva à tela de entrar', async () => {
    render(
      <ProvedorSessao>
        <MemoryRouter initialEntries={['/admin']}>
          <Rotas />
        </MemoryRouter>
      </ProvedorSessao>,
    )
    expect(await screen.findByRole('button', { name: 'Entrar' })).toBeInTheDocument()
    expect(screen.getByLabelText('Nome de acesso')).toBeInTheDocument()
  })
})
