import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import * as dados from '../dados/planejamento'
import { respostasSuporte } from '../lib/suporte'
import RespostaSuporte from './RespostaSuporte'

vi.mock('../dados/planejamento')
const d = vi.mocked(dados)

describe('resposta do Carlos ao Suporte (Tata 19/12)', () => {
  beforeEach(() => { vi.resetAllMocks(); d.responderSuporte.mockResolvedValue() })

  it('frases prontas conforme o pedido da van', () => {
    expect(respostasSuporte('Cliente demorando', false)).toEqual(['Liguei, o cliente está descendo', 'Não atende, tentem tocar', 'Podem ir para o próximo, volta depois', 'Atendimento cancelado'])
    expect(respostasSuporte('Cliente não trouxe o pet', false)[0]).toBe('Liguei, o cliente está descendo')
    expect(respostasSuporte(null, true)).toEqual(['Ligado'])
    expect(respostasSuporte('Portão fechado', false)).toEqual(['Estou vendo, já retorno', 'Resolvido'])
  })

  it('escolhe na lista e manda para a van', async () => {
    const u = userEvent.setup()
    render(<RespostaSuporte atendimentoId="a1" motivo="Cliente demorando" zonaAzul={false} />)
    await u.selectOptions(screen.getByLabelText('Resposta para a van'), 'Não atende, tentem tocar')
    await u.click(screen.getByRole('button', { name: 'Enviar' }))
    expect(d.responderSuporte).toHaveBeenCalledWith('a1', 'Não atende, tentem tocar')
    expect(await screen.findByText(/Você respondeu às .*: Não atende, tentem tocar/)).toBeInTheDocument()
  })

  it('"Escrever resposta" abre o campo de texto', async () => {
    const u = userEvent.setup()
    render(<RespostaSuporte atendimentoId="a1" motivo="Portão fechado" zonaAzul={false} />)
    await u.selectOptions(screen.getByLabelText('Resposta para a van'), 'Escrever resposta')
    await u.type(screen.getByLabelText('Escreva a resposta'), 'Já liguei para o porteiro')
    await u.click(screen.getByRole('button', { name: 'Enviar' }))
    expect(d.responderSuporte).toHaveBeenCalledWith('a1', 'Já liguei para o porteiro')
  })
})
