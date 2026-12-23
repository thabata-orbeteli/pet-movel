import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import * as dados from '../dados/precos'
import Comissoes from './Comissoes'

vi.mock('../dados/precos')
const m = vi.mocked(dados)

beforeEach(() => {
  vi.resetAllMocks()
  m.listarServicos.mockResolvedValue([{ id: 'tosa', nome: 'Tosa da raça', descricao: null, ordem: 2, ativo: true }])
  m.listarTiposComissao.mockResolvedValue([{ id: 'ct', nome: 'Tosa da raça', valor: 25, servico_id: 'tosa', marcada_pela_equipe: false, ativo: true },
    { id: 'g', nome: 'G', valor: 15, servico_id: null, marcada_pela_equipe: true, ativo: true },
  ])
  m.mudarTipoComissao.mockResolvedValue()
  m.criarTipoComissao.mockResolvedValue()
})

describe('Comissões (Equipe, U96)', () => {
  it('edita o valor da comissão G, que não tem serviço', async () => {
    const u = userEvent.setup()
    render(<MemoryRouter><Comissoes /></MemoryRouter>)
    const secao = await screen.findByRole('region', { name: 'Comissões' })
    expect(secao).toHaveTextContent('Marcada pela equipe ao finalizar')
    expect(secao).toHaveTextContent('Valor novo vale para os próximos atendimentos')
    const campo = within(secao).getByLabelText('Valor padrão G')
    await u.clear(campo)
    await u.type(campo, '18,50')
    await u.click(within(campo.closest('tr')!).getByRole('button', { name: 'Salvar' }))
    await waitFor(() => expect(m.mudarTipoComissao).toHaveBeenCalledWith('g', { valor: 18.5 }))
  })

  it('cria um tipo de comissão novo marcado pela equipe', async () => {
    const u = userEvent.setup()
    render(<MemoryRouter><Comissoes /></MemoryRouter>)
    const secao = await screen.findByRole('region', { name: 'Comissões' })
    await u.click(within(secao).getByRole('button', { name: '+ Comissão' }))
    await u.type(within(secao).getByLabelText('Nome da comissão'), 'Nó')
    await u.type(within(secao).getByLabelText('Valor da comissão'), '7')
    expect(within(secao).getByRole('checkbox', { name: 'Marcada pela equipe ao finalizar' })).toBeChecked()
    await u.click(within(within(secao).getByRole('form', { name: 'Nova comissão' })).getByRole('button', { name: 'Salvar' }))
    await waitFor(() => expect(m.criarTipoComissao).toHaveBeenCalledWith('Nó', 7, null, true))
  })
})
