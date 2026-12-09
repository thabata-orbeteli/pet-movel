import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { MemoryRouter } from 'react-router'
import * as dados from '../dados/caixa'
import * as dadosFatura from '../dados/fatura'
import CaixasDoDia from './CaixasDoDia'

vi.mock('../dados/caixa')
vi.mock('../dados/fatura')
const d = vi.mocked(dados)
const df = vi.mocked(dadosFatura)

const caixas = (fechado = false): dados.CaixaAdmin[] => [
  {
    vanId: 'v1', vanNome: 'Van 1',
    caixa: {
      id: 'cx1', saldo_inicial: 200, fechado_em: fechado ? '2026-12-03T22:00:00Z' : null,
      saldo_conferido: fechado ? 320 : null, saldo_calculado: fechado ? 330 : null, reposicao: fechado ? 50 : null, observacao: null,
      reaberto_em: null, motivo_reabertura: null,
      equipe_conferiu_em: null, equipe_contado: null, equipe_saldo_calculado: null,
    },
    movimentos: [
      { id: 'm1', tipo: 'gasto', valor: 120, hora: '2026-12-03T11:10:00Z', descricao: 'Gasolina', foto: 'e1/v1/m1.jpg', aposFechamento: false },
      { id: 'm2', tipo: 'recebimento', valor: 300, hora: '2026-12-03T12:30:00Z', descricao: 'Recebi · fatura · Priscila', foto: null, aposFechamento: false },
      { id: 'm3', tipo: 'vale', valor: 50, hora: '2026-12-03T16:00:00Z', descricao: 'Vale · Larissa', foto: null, aposFechamento: false },
    ],
  },
  { vanId: 'v2', vanNome: 'Van 2', caixa: null, movimentos: [] },
]

beforeEach(() => {
  vi.resetAllMocks()
  d.carregarCaixasDoDia.mockResolvedValue(caixas())
  d.fecharCaixa.mockResolvedValue()
  d.reabrirCaixa.mockResolvedValue()
})

describe('Caixas do dia (admin)', () => {
  it('movimentos por van com saldo calculado e foto do cupom', async () => {
    const u = userEvent.setup()
    d.linkFoto.mockResolvedValue('https://exemplo/assinado')
    const abrir = vi.spyOn(window, 'open').mockImplementation(() => null)
    render(<CaixasDoDia />)
    const v1 = within(await screen.findByRole('region', { name: 'Van 1' }))
    expect(v1.getByText('Saldo calculado: R$ 330,00')).toBeInTheDocument()
    expect(v1.getByText(/vales R\$ 50,00/)).toBeInTheDocument()
    await u.click(v1.getByRole('button', { name: 'Ver cupom' }))
    await waitFor(() => expect(abrir).toHaveBeenCalledWith('https://exemplo/assinado', '_blank', 'noopener'))
    expect(d.linkFoto).toHaveBeenCalledWith('e1/v1/m1.jpg')
    expect(within(screen.getByRole('region', { name: 'Van 2' })).getByText('Caixa não aberto neste dia.')).toBeInTheDocument()
  })

  it('"+ Suprimento": lança com o mesmo id e soma no saldo; também em van sem caixa aberto (U12, U17)', async () => {
    const u = userEvent.setup()
    d.lancarDinheiroCarlos.mockResolvedValue()
    const lista = caixas()
    lista[0].movimentos.push({ id: 'm4', tipo: 'dinheiro_carlos', valor: 40, hora: '2026-12-03T17:00:00Z', descricao: 'Suprimento · troco', foto: null, aposFechamento: false })
    d.carregarCaixasDoDia.mockResolvedValue(lista)
    render(<CaixasDoDia />)
    const v1 = within(await screen.findByRole('region', { name: 'Van 1' }))
    expect(v1.getByText('Saldo calculado: R$ 370,00')).toBeInTheDocument()
    expect(v1.getByText(/Sobrou do dia anterior R\$ 200,00 · suprimento R\$ 40,00/)).toBeInTheDocument()
    expect(v1.getByText('+ R$ 40,00')).toBeInTheDocument()
    await u.click(v1.getByRole('button', { name: 'Suprimento na Van 1' }))
    const f = within(v1.getByRole('group', { name: 'Suprimento' }))
    await u.type(f.getByLabelText('Valor'), '200')
    await u.type(f.getByLabelText('Observação (opcional)'), 'emergência')
    await u.click(f.getByRole('button', { name: 'Lançar' }))
    await waitFor(() => expect(d.lancarDinheiroCarlos).toHaveBeenCalledWith(expect.any(String), 'v1', expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/), 200, 'emergência'))
    const v2 = within(screen.getByRole('region', { name: 'Van 2' }))
    expect(v2.getByRole('button', { name: 'Suprimento na Van 2' })).toBeInTheDocument()
  })

  it('conferência da equipe: ainda não conferiu (U17)', async () => {
    render(<CaixasDoDia />)
    const v1 = within(await screen.findByRole('region', { name: 'Van 1' }))
    expect(v1.getByText('Equipe ainda não conferiu o caixa')).toBeInTheDocument()
  })

  it('conferência da equipe: diferença entre o contado e o calculado (U17)', async () => {
    const lista = caixas()
    lista[0].caixa = { ...lista[0].caixa!, equipe_conferiu_em: '2026-12-03T21:05:00Z', equipe_contado: 320, equipe_saldo_calculado: 330 }
    d.carregarCaixasDoDia.mockResolvedValue(lista)
    render(<CaixasDoDia />)
    const v1 = within(await screen.findByRole('region', { name: 'Van 1' }))
    expect(v1.getByText('Equipe conferiu às 18:05: contou R$ 320,00, calculado R$ 330,00 (falta de R$ 10,00)')).toBeInTheDocument()
  })

  it('diferença da equipe: o Carlos fecha com o que ela contou (U18)', async () => {
    const u = userEvent.setup()
    const lista = caixas()
    lista[0].caixa = { ...lista[0].caixa!, equipe_conferiu_em: '2026-12-03T21:05:00Z', equipe_contado: 320, equipe_saldo_calculado: 330 }
    d.carregarCaixasDoDia.mockResolvedValue(lista)
    render(<CaixasDoDia />)
    const v1 = within(await screen.findByRole('region', { name: 'Van 1' }))
    await u.click(v1.getByRole('button', { name: 'Conferir e fechar' }))
    expect(v1.getByRole('checkbox', { name: /Fechar com o que a equipe contou: R\$ 320,00/ })).toBeChecked()
    await u.click(v1.getByRole('button', { name: 'Fechar o caixa do dia' }))
    await waitFor(() => expect(d.fecharCaixa).toHaveBeenCalledWith('cx1', 320, 0, null))
  })

  it('conferir e fechar sem pedir o dinheiro contado, com a reposição (D-044)', async () => {
    const u = userEvent.setup()
    render(<CaixasDoDia />)
    const v1 = within(await screen.findByRole('region', { name: 'Van 1' }))
    await u.click(v1.getByRole('button', { name: 'Conferir e fechar' }))
    expect(v1.queryByLabelText('Dinheiro contado')).toBeNull()
    expect(v1.getByText('Fecha com o saldo calculado: R$ 330,00')).toBeInTheDocument()
    await u.type(v1.getByLabelText('Reposição da emergência'), '50')
    d.carregarCaixasDoDia.mockResolvedValue(caixas(true))
    await u.click(v1.getByRole('button', { name: 'Fechar o caixa do dia' }))
    await waitFor(() => expect(d.fecharCaixa).toHaveBeenCalledWith('cx1', null, 50, null))
    expect(await v1.findByRole('status')).toHaveTextContent('Fechado · saldo R$ 320,00 (diferença de -R$ 10,00) · repôs R$ 50,00')
  })

  it('erro do banco aparece em português', async () => {
    const u = userEvent.setup()
    d.fecharCaixa.mockRejectedValue(new Error('Caixa não encontrado ou já fechado'))
    render(<CaixasDoDia />)
    const v1 = within(await screen.findByRole('region', { name: 'Van 1' }))
    await u.click(v1.getByRole('button', { name: 'Conferir e fechar' }))
    await u.click(v1.getByRole('button', { name: 'Fechar o caixa do dia' }))
    expect(await v1.findByRole('alert')).toHaveTextContent('Caixa não encontrado ou já fechado')
  })

  it('movimentos de depois do fechamento aparecem à parte, fora do saldo, e o Carlos reabre com motivo', async () => {
    const u = userEvent.setup()
    const fechado = caixas(true)
    fechado[0].movimentos.push(
      { id: 'm4', tipo: 'vale', valor: 40, hora: '2026-12-03T23:00:00Z', descricao: 'Vale · Bruno', foto: null, aposFechamento: true },
    )
    d.carregarCaixasDoDia.mockResolvedValue(fechado)
    render(<CaixasDoDia />)
    const v1 = within(await screen.findByRole('region', { name: 'Van 1' }))
    const depois = within(v1.getByRole('group', { name: 'Depois do fechamento' }))
    expect(depois.getByText('Vale · Bruno')).toBeInTheDocument()
    expect(v1.getByText('Saldo calculado: R$ 330,00')).toBeInTheDocument()
    expect(v1.getByText(/vales R\$ 50,00/)).toBeInTheDocument()

    await u.click(v1.getByRole('button', { name: 'Reabrir' }))
    await u.click(v1.getByRole('button', { name: 'Reabrir o caixa' }))
    expect(v1.getByRole('alert')).toHaveTextContent('Diga o motivo para reabrir.')
    expect(d.reabrirCaixa).not.toHaveBeenCalled()
    await u.type(v1.getByLabelText('Motivo para reabrir'), 'vale chegou depois')
    await u.click(v1.getByRole('button', { name: 'Reabrir o caixa' }))
    await waitFor(() => expect(d.reabrirCaixa).toHaveBeenCalledWith('cx1', 'vale chegou depois'))
    expect(d.carregarCaixasDoDia).toHaveBeenCalledTimes(2)
  })

  it('"A conferir": recebimentos da van com link para a fatura e "Confirmar"', async () => {
    d.carregarCaixasDoDia.mockResolvedValue(caixas())
    df.listarAConferir.mockResolvedValueOnce([
      { id: 'p1', valor: 300, data: '2026-12-03', obs: 'Recebido pela Van 1 (fatura)', faturaId: 'f9', cliente: 'Priscila', mes: '2026-11-01' },
    ]).mockResolvedValueOnce([])
    df.confirmarPagamento.mockResolvedValue()
    render(<MemoryRouter><CaixasDoDia /></MemoryRouter>)
    const sec = within(await screen.findByRole('region', { name: 'Recebimentos a conferir' }))
    expect(sec.getByRole('link', { name: 'Priscila' })).toHaveAttribute('href', '/admin/faturas/f9')
    await userEvent.click(sec.getByRole('button', { name: 'Confirmar R$ 300,00 de Priscila' }))
    expect(df.confirmarPagamento).toHaveBeenCalledWith('p1')
    await waitFor(() => expect(screen.queryByRole('region', { name: 'Recebimentos a conferir' })).not.toBeInTheDocument())
  })
})
