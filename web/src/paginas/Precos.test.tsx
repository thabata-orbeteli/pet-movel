import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import * as dados from '../dados/precos'
import Precos from './Precos'

vi.mock('../dados/precos')
const m = vi.mocked(dados)

beforeEach(() => {
  vi.resetAllMocks()
  m.listarServicos.mockResolvedValue([
    { id: 'banho', nome: 'Banho', descricao: 'já inclui tosa higiênica', ordem: 1, ativo: true },
    { id: 'tosa', nome: 'Tosa da raça', descricao: null, ordem: 2, ativo: true },
  ])
  m.listarTabelas.mockResolvedValue([{ id: 't1', nome: 'Tabela 2026', vigencia_inicio: '2026-01-01' }])
  m.listarEspecies.mockResolvedValue([{ id: 'cao', nome: 'Cão' }])
  m.listarRacas.mockResolvedValue([{ id: 'shih', especie_id: 'cao', nome: 'Shih-tzu', porte_padrao: 'P', ativa: true }])
  m.listarTiposComissao.mockResolvedValue([{ id: 'ct', nome: 'Tosa da raça', valor: 25, servico_id: 'tosa', marcada_pela_equipe: false, ativo: true },
    { id: 'g', nome: 'G', valor: 15, servico_id: null, marcada_pela_equipe: true, ativo: true },
  ])
  m.listarPrecosRaca.mockResolvedValue([])
  m.listarPrecosProprios.mockResolvedValue([])
  m.listarPrecosServico.mockResolvedValue([{ id: 'p1', servico_id: 'banho', especie_id: 'cao', porte: 'P', valor: 85 }])
  m.salvarPrecoServico.mockResolvedValue()
  m.mudarTipoComissao.mockResolvedValue()
  m.criarTipoComissao.mockResolvedValue()
})

describe('Precos', () => {
  it('mostra a tabela vigente e grava um preço ao sair do campo', async () => {
    const u = userEvent.setup()
    render(<MemoryRouter><Precos /></MemoryRouter>)
    await waitFor(() => expect(screen.getByLabelText('Banho P')).toHaveValue('R$ 85,00'))
    expect(screen.getByLabelText('Comissão Tosa da raça')).toHaveValue('R$ 25,00')
    await u.type(screen.getByLabelText('Banho M'), '100')
    await u.tab()
    await waitFor(() => expect(m.salvarPrecoServico).toHaveBeenCalledWith('t1', 'banho', 'cao', 'M', 100))
  })

  it('edita o valor da comissão G, que não tem serviço', async () => {
    const u = userEvent.setup()
    render(<MemoryRouter><Precos /></MemoryRouter>)
    const secao = await screen.findByRole('region', { name: 'Comissões' })
    expect(secao).toHaveTextContent('Marcada pela equipe ao finalizar')
    expect(secao).toHaveTextContent('o que já foi finalizado não muda')
    const campo = within(secao).getByLabelText('Valor padrão G')
    await u.clear(campo)
    await u.type(campo, '18,50')
    await u.click(within(campo.closest('li')!).getByRole('button', { name: 'Gravar valor' }))
    await waitFor(() => expect(m.mudarTipoComissao).toHaveBeenCalledWith('g', { valor: 18.5 }))
  })

  it('cria um tipo de comissão novo marcado pela equipe', async () => {
    const u = userEvent.setup()
    render(<MemoryRouter><Precos /></MemoryRouter>)
    const secao = await screen.findByRole('region', { name: 'Comissões' })
    await u.click(within(secao).getByRole('button', { name: '+ Comissão' }))
    await u.type(within(secao).getByLabelText('Nome da comissão'), 'Nó')
    await u.type(within(secao).getByLabelText('Valor da comissão'), '7')
    expect(within(secao).getByRole('checkbox', { name: 'Marcada pela equipe ao finalizar' })).toBeChecked()
    await u.click(within(secao).getByRole('button', { name: 'Criar comissão' }))
    await waitFor(() => expect(m.criarTipoComissao).toHaveBeenCalledWith('Nó', 7, null, true))
  })
  it('U69: "+ Nova tabela" cria a tabela com data futura e já deixa escolhida para digitar os valores', async () => {
    const u = userEvent.setup()
    m.criarReajuste.mockResolvedValue('t2')
    render(<MemoryRouter><Precos /></MemoryRouter>)
    await u.click(await screen.findByRole('button', { name: '+ Nova tabela' }))
    const form = screen.getByRole('form', { name: 'Nova tabela' })
    await u.type(within(form).getByLabelText('Nome (opcional)'), 'Tabela 2027')
    await u.click(within(form).getByRole('button', { name: 'Criar e digitar os valores' }))
    expect(screen.getByRole('status')).toHaveTextContent('Escolha o dia')
    await u.type(within(form).getByLabelText('Começa a valer em'), '2027-01-15')
    m.listarTabelas.mockResolvedValue([{ id: 't1', nome: 'Tabela 2026', vigencia_inicio: '2026-01-01' },
      { id: 't2', nome: 'Tabela 2027', vigencia_inicio: '2027-01-15' }])
    await u.click(within(form).getByRole('button', { name: 'Criar e digitar os valores' }))
    await waitFor(() => expect(m.criarReajuste).toHaveBeenCalledWith('Tabela 2027', '2027-01-15', 0))
    expect(await screen.findByText(/Você está mexendo na Tabela 2027, que só vale a partir de 15\/01\/2027/)).toBeInTheDocument()
  })
})
