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
  m.listarEspecies.mockResolvedValue([{ id: 'cao', nome: 'Cão' }, { id: 'gato', nome: 'Gato' }])
  m.listarRacas.mockResolvedValue([{ id: 'shih', especie_id: 'cao', nome: 'Shih-tzu', porte_padrao: 'P', pelagem_padrao: 'Longa', ativa: true }])
  m.listarTiposComissao.mockResolvedValue([{ id: 'ct', nome: 'Tosa da raça', valor: 25, servico_id: 'tosa', marcada_pela_equipe: false, ativo: true },
    { id: 'g', nome: 'G', valor: 15, servico_id: null, marcada_pela_equipe: true, ativo: true },
  ])
  m.listarPrecosRaca.mockResolvedValue([])
  m.listarPrecosProprios.mockResolvedValue([])
  m.listarPrecosServico.mockResolvedValue([
    { id: 'p1', servico_id: 'banho', especie_id: 'cao', porte: 'P', valor: 85 },
    { id: 'p2', servico_id: 'banho', especie_id: 'gato', porte: 'P', valor: 90 },
  ])
  m.mudarServico.mockResolvedValue()
  m.salvarPrecoServico.mockResolvedValue()
  m.mudarTipoComissao.mockResolvedValue()
  m.criarTipoComissao.mockResolvedValue()
})

describe('Precos', () => {
  it('mostra uma tabela para cão e outra para gato e grava o preço da espécie certa ao sair do campo', async () => {
    const u = userEvent.setup()
    render(<MemoryRouter><Precos /></MemoryRouter>)
    const cao = await screen.findByRole('region', { name: 'Cão' })
    const gato = screen.getByRole('region', { name: 'Gato' })
    await waitFor(() => expect(within(cao).getByLabelText('Cão · Banho P')).toHaveValue('R$ 85,00'))
    expect(within(gato).getByLabelText('Gato · Banho P')).toHaveValue('R$ 90,00')
    await u.type(within(gato).getByLabelText('Gato · Banho M'), '100')
    await u.tab()
    await waitFor(() => expect(m.salvarPrecoServico).toHaveBeenCalledWith('t1', 'banho', 'gato', 'M', 100))
    await u.click(within(cao).getByRole('button', { name: 'Desativar Tosa da raça (Cão)' }))
    expect(m.mudarServico).toHaveBeenCalledWith('tosa', { ativo: false })
  })

  it('U96: a tela fica só com tabela e grades (sem comissões, raças e peso na van)', async () => {
    render(<MemoryRouter><Precos /></MemoryRouter>)
    await screen.findByRole('region', { name: 'Cão' })
    expect(screen.queryByRole('region', { name: 'Comissões' })).not.toBeInTheDocument()
    expect(screen.queryByText('Raças')).not.toBeInTheDocument()
    expect(screen.queryByText('Peso na van')).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: '+ Tabela' })).not.toBeInTheDocument()
  })

  it('U96: "Novos preços a partir de…" com "Digitar os valores" cria a tabela e deixa escolhida', async () => {
    const u = userEvent.setup()
    m.criarReajuste.mockResolvedValue('t2')
    render(<MemoryRouter><Precos /></MemoryRouter>)
    await u.click(await screen.findByRole('button', { name: 'Novos preços a partir de…' }))
    const form = screen.getByRole('form', { name: 'Novos preços' })
    await u.click(within(form).getByLabelText('Digitar os valores'))
    await u.click(within(form).getByRole('button', { name: 'Criar' }))
    expect(within(form).getByRole('status')).toHaveTextContent('Escolha o dia')
    await u.type(within(form).getByLabelText('A partir de'), '2099-01-15')
    m.listarTabelas.mockResolvedValue([{ id: 't1', nome: 'Tabela 2026', vigencia_inicio: '2026-01-01' },
      { id: 't2', nome: 'Tabela 15/01/2099', vigencia_inicio: '2099-01-15' }])
    await u.click(within(form).getByRole('button', { name: 'Criar' }))
    await waitFor(() => expect(m.criarReajuste).toHaveBeenCalledWith('Tabela 15/01/2099', '2099-01-15', 0, []))
    expect(await screen.findByText(/Você está mexendo na Tabela 15\/01\/2099/)).toBeInTheDocument()
  })

  it('U96: percentual sobe a tabela e os pets marcados (o Carlos desmarca quem não sobe)', async () => {
    const u = userEvent.setup()
    m.criarReajuste.mockResolvedValue('t2')
    m.listarPrecosProprios.mockResolvedValue([
      { id: 'pc1', servico_id: 'banho', valor: 120, cliente_id: 'c1', pet_id: 'p1', cliente: { nome: 'Ana' }, pet: { nome: 'Thor' }, servico: { nome: 'Banho' } },
      { id: 'pc2', servico_id: 'banho', valor: 85, cliente_id: 'c2', pet_id: 'p2', cliente: { nome: 'Bruno' }, pet: { nome: 'Mel' }, servico: { nome: 'Banho' } },
    ])
    render(<MemoryRouter><Precos /></MemoryRouter>)
    await u.click(await screen.findByRole('button', { name: 'Novos preços a partir de…' }))
    const form = screen.getByRole('form', { name: 'Novos preços' })
    await u.type(within(form).getByLabelText('A partir de'), '2099-01-01')
    await u.type(within(form).getByLabelText('Percentual'), '8')
    expect(await within(form).findByText(/Thor \(Ana\) · Banho/)).toBeInTheDocument()
    expect(within(form).getByText('129,60', { exact: false })).toBeInTheDocument()
    await u.click(within(form).getByRole('checkbox', { name: /Mel \(Bruno\)/ }))
    expect(within(form).getByText(/fica R\$\s85,00/)).toBeInTheDocument()
    await u.click(within(form).getByRole('button', { name: 'Criar' }))
    await waitFor(() => expect(m.criarReajuste).toHaveBeenCalledWith('Tabela 01/01/2099', '2099-01-01', 8, ['pc1']))
  })
})
