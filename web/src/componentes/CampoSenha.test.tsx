import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { describe, expect, it } from 'vitest'
import CampoSenha from './CampoSenha'

function Teste() {
  const [s, setS] = useState('')
  return <CampoSenha rotulo="Senha" value={s} onChange={(e) => setS(e.target.value)} autoComplete="current-password" />
}

describe('CampoSenha (Tata 21/12)', () => {
  it('"Ver" mostra o que foi digitado e "Esconder" volta a esconder', async () => {
    const u = userEvent.setup()
    render(<Teste />)
    const campo = screen.getByLabelText('Senha')
    await u.type(campo, 'segredo1')
    expect(campo).toHaveAttribute('type', 'password')
    await u.click(screen.getByRole('button', { name: 'Ver senha' }))
    expect(campo).toHaveAttribute('type', 'text')
    expect(campo).toHaveValue('segredo1')
    await u.click(screen.getByRole('button', { name: 'Esconder senha' }))
    expect(campo).toHaveAttribute('type', 'password')
  })
})
