import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import CampoCidade from './CampoCidade'

describe('cidade com lista suspensa (R78)', () => {
  it('oferece as três cidades e cadastra uma nova digitando', async () => {
    const u = userEvent.setup()
    const muda = vi.fn()
    render(<CampoCidade valor={null} onChange={muda} />)
    await u.click(screen.getByRole('combobox', { name: 'Cidade' }))
    expect(screen.getAllByRole('option').map((o) => o.textContent)).toEqual(
      expect.arrayContaining([expect.stringContaining('São Bernardo do Campo'), expect.stringContaining('Santo André'), expect.stringContaining('São Caetano do Sul')]))
    await u.click(screen.getByRole('option', { name: /Santo André/ }))
    expect(muda).toHaveBeenLastCalledWith('Santo André')
    await u.clear(screen.getByRole('combobox', { name: 'Cidade' }))
    await u.type(screen.getByRole('combobox', { name: 'Cidade' }), 'Mauá')
    await u.click(screen.getByRole('option', { name: /Cadastrar/ }))
    expect(muda).toHaveBeenLastCalledWith('Mauá')
  })
})
