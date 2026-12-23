import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import * as dados from '../dados/planejamento'
import RespostaSuporte from './RespostaSuporte'

vi.mock('../dados/planejamento')
const d = vi.mocked(dados)
const botoes = () => screen.queryAllByRole('button').map((b) => b.textContent)

describe('resposta de um toque ao "Avisar" da van (U119)', () => {
  beforeEach(() => { vi.resetAllMocks(); d.responderSuporte.mockResolvedValue() })

  it('cada pedido tem as suas respostas; observação não tem', () => {
    const r = render(<RespostaSuporte atendimentoId="a1" tipo="chamar_cliente" />)
    expect(botoes()).toEqual(['Descendo', 'Não atende, toquem na casa/portaria', 'Seguir para o próximo', 'Me liguem'])
    r.rerender(<RespostaSuporte atendimentoId="a1" tipo="zona_azul" />)
    expect(botoes()).toEqual(['Ligado'])
    r.rerender(<RespostaSuporte atendimentoId="a1" tipo="observacao" />)
    expect(botoes()).toEqual([])
  })

  it('um toque manda; se falhar, mostra o erro', async () => {
    const u = userEvent.setup()
    render(<RespostaSuporte atendimentoId="a1" tipo="chamar_cliente" />)
    await u.click(screen.getByRole('button', { name: 'Descendo' }))
    expect(d.responderSuporte).toHaveBeenCalledWith('a1', 'Descendo', 'chamar_cliente')
    d.responderSuporte.mockRejectedValue(new Error('Sem internet'))
    await u.click(screen.getByRole('button', { name: 'Descendo' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Sem internet')
  })
})
