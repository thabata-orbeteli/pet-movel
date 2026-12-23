import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import FaixaCnpj from './FaixaCnpj'

describe('Faixa do CNPJ no caixa da van (U109)', () => {
  it('mostra o CNPJ formatado, sem a razão social e sem "Copiar" (Thábata 23/12)', () => {
    render(<FaixaCnpj dados={{ cnpj: '12345678000190', razao_social: 'Empresa Exemplo Ltda' }} />)
    const faixa = screen.getByLabelText('CNPJ para a nota')
    expect(faixa).toHaveTextContent('Nota fiscal no CNPJ 12.345.678/0001-90')
    expect(faixa).not.toHaveTextContent('Empresa Exemplo')
    expect(screen.queryByRole('button')).not.toBeInTheDocument()
  })

  it('sem CNPJ no cadastro a faixa some', () => {
    const { container } = render(<FaixaCnpj dados={null} />)
    expect(container).toBeEmptyDOMElement()
  })
})
