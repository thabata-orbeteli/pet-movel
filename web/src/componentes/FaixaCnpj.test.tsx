import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import FaixaCnpj from './FaixaCnpj'

describe('Faixa do CNPJ no caixa da van (U109)', () => {
  it('mostra o CNPJ formatado, sem a razão social, e copia', async () => {
    const u = userEvent.setup()
    const escrever = vi.spyOn(navigator.clipboard, 'writeText').mockResolvedValue()
    render(<FaixaCnpj dados={{ cnpj: '12345678000190', razao_social: 'Empresa Exemplo Ltda' }} />)
    const faixa = screen.getByLabelText('CNPJ para a nota')
    expect(faixa).toHaveTextContent('Nota fiscal no CNPJ 12.345.678/0001-90')
    expect(faixa).not.toHaveTextContent('Empresa Exemplo')
    await u.click(screen.getByRole('button', { name: 'Copiar' }))
    expect(escrever).toHaveBeenCalledWith('12.345.678/0001-90')
    expect(await screen.findByRole('button', { name: 'Copiado' })).toBeInTheDocument()
  })

  it('sem CNPJ no cadastro a faixa some', () => {
    const { container } = render(<FaixaCnpj dados={null} />)
    expect(container).toBeEmptyDOMElement()
  })
})
