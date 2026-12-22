import { fireEvent, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import SeletorDia from './SeletorDia'

describe('SeletorDia (U112)', () => {
  it('setas andam um dia, o calendário escolhe e o máximo trava a seta', async () => {
    const u = userEvent.setup()
    const trocar = vi.fn()
    render(<SeletorDia dia="2026-12-31" max="2026-12-31" onTrocar={trocar} />)
    await u.click(screen.getByRole('button', { name: 'Dia anterior' }))
    expect(trocar).toHaveBeenLastCalledWith('2026-12-30')
    expect(screen.getByRole('button', { name: 'Próximo dia' })).toBeDisabled()
    fireEvent.change(screen.getByLabelText('Dia'), { target: { value: '2026-12-01' } })
    expect(trocar).toHaveBeenLastCalledWith('2026-12-01')
  })

  it('virada de mês e de ano', async () => {
    const u = userEvent.setup()
    const trocar = vi.fn()
    render(<SeletorDia dia="2026-12-31" onTrocar={trocar} />)
    await u.click(screen.getByRole('button', { name: 'Próximo dia' }))
    expect(trocar).toHaveBeenLastCalledWith('2027-01-01')
  })
})
