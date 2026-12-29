import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { MemoryRouter } from 'react-router'
import * as dados from '../dados/caixa'
import * as dadosFatura from '../dados/fatura'
import * as dadosPlan from '../dados/planejamento'
import { somarDiasData } from '../lib/pontoAdmin'
import { EVENTO_NOVIDADE } from '../lib/useAtualizar'
import { hojeSP } from '../lib/van'
import CaixasDoDia from './CaixasDoDia'

vi.mock('../dados/caixa')
vi.mock('../dados/fatura')
vi.mock('../dados/planejamento')
const d = vi.mocked(dados)
const df = vi.mocked(dadosFatura)
const dp = vi.mocked(dadosPlan)

const caixas = (fechado = false): dados.CaixaAdmin[] => [
  {
    vanId: 'v1', vanNome: 'Van 1', diaAnterior: '2026-12-01',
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
  d.listasLancamentoCarlos.mockResolvedValue({
    categorias: [{ id: 'cat1', nome: 'Vans › Combustível' }],
    pessoas: [{ id: 'p1', nome: 'Larissa' }],
  })
  dp.listarClientesAtivos.mockResolvedValue([
    { id: 'c1', nome: 'Priscila', torre: null, apto: null, bairro: 'Centro', condominio: null },
  ])
})

describe('Caixas do dia (admin)', () => {
  it('movimentos por van com saldo calculado e foto do cupom', async () => {
    const u = userEvent.setup()
    d.linkFoto.mockResolvedValue('https://exemplo/assinado')
    const abrir = vi.spyOn(window, 'open').mockImplementation(() => null)
    render(<CaixasDoDia />)
    const v1 = within(await screen.findByRole('region', { name: 'Van 1' }))
    expect(v1.getByLabelText('Saldo calculado: R$ 330,00')).toBeInTheDocument()
    expect(v1.getByText('Vales', { selector: 'dt' }).nextSibling).toHaveTextContent('R$ 50,00')
    await u.click(v1.getByRole('button', { name: 'Cupom' }))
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
    expect(v1.getByLabelText('Saldo calculado: R$ 370,00')).toBeInTheDocument()
    expect(v1.getByText('Sobrou de 01/12').nextSibling).toHaveTextContent('R$ 200,00')
    expect(v1.getByText('Suprimento', { selector: 'dt' }).nextSibling).toHaveTextContent('R$ 40,00')
    expect(v1.getByText('+ R$ 40,00')).toBeInTheDocument()
    await u.click(v1.getByRole('button', { name: 'Lançar na Van 1' }))
    await u.click(v1.getByRole('menuitem', { name: 'Suprimento na Van 1' }))
    const f = within(v1.getByRole('group', { name: 'Suprimento' }))
    await u.type(f.getByLabelText('Valor'), '200')
    await u.type(f.getByLabelText('Observação (opcional)'), 'emergência')
    await u.click(f.getByRole('button', { name: 'Lançar' }))
    await waitFor(() => expect(d.lancarDinheiroCarlos).toHaveBeenCalledWith(expect.any(String), 'v1', expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/), 200, 'emergência'))
    const v2 = within(screen.getByRole('region', { name: 'Van 2' }))
    expect(v2.getByRole('button', { name: 'Lançar na Van 2' })).toBeInTheDocument()
  })

  it('dia que ainda não chegou, escolhido no calendário: lança suprimento, sem fechar nem lançar gasto (21/12)', async () => {
    const u = userEvent.setup()
    d.lancarDinheiroCarlos.mockResolvedValue()
    const amanha = somarDiasData(hojeSP(), 1)
    render(<CaixasDoDia />)
    await screen.findByRole('region', { name: 'Van 1' })
    fireEvent.change(screen.getByLabelText('Dia'), { target: { value: amanha } })
    const v1 = within(screen.getByRole('region', { name: 'Van 1' }))
    await waitFor(() => expect(v1.queryByRole('button', { name: 'Conferir e fechar' })).toBeNull())
    expect(v1.queryByRole('menuitem', { name: 'Gasto na Van 1' })).toBeNull()
    expect(v1.queryByText('Equipe ainda não conferiu o caixa')).toBeNull()
    expect(within(screen.getByRole('region', { name: 'Van 2' })).getByText(/Este dia ainda não chegou/)).toBeInTheDocument()
    await u.click(v1.getByRole('button', { name: 'Lançar na Van 1' }))
    expect(v1.queryByRole('menuitem', { name: 'Gasto na Van 1' })).toBeNull()
    await u.click(v1.getByRole('menuitem', { name: 'Suprimento na Van 1' }))
    const f = within(v1.getByRole('group', { name: 'Suprimento' }))
    await u.type(f.getByLabelText('Valor'), '50')
    await u.click(f.getByRole('button', { name: 'Lançar' }))
    await waitFor(() => expect(d.lancarDinheiroCarlos).toHaveBeenCalledWith(expect.any(String), 'v1', amanha, 50, null))
    // mais de 7 dias à frente: sem suprimento
    fireEvent.change(screen.getByLabelText('Dia'), { target: { value: somarDiasData(hojeSP(), 8) } })
    expect(await screen.findByText('Suprimento só até 7 dias à frente.')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /^Lançar na/ })).toBeNull()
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

  it('conferir e fechar sem pedir o dinheiro contado nem reposição (D-044, U126)', async () => {
    const u = userEvent.setup()
    render(<CaixasDoDia />)
    const v1 = within(await screen.findByRole('region', { name: 'Van 1' }))
    await u.click(v1.getByRole('button', { name: 'Conferir e fechar' }))
    expect(v1.queryByLabelText('Dinheiro contado')).toBeNull()
    expect(v1.getByText('Fecha com o saldo calculado: R$ 330,00')).toBeInTheDocument()
    expect(v1.queryByLabelText(/Reposição/)).toBeNull()
    expect(v1.getByText('O próximo caixa começa com R$ 330,00')).toBeInTheDocument()
    d.carregarCaixasDoDia.mockResolvedValue(caixas(true))
    await u.click(v1.getByRole('button', { name: 'Fechar o caixa do dia' }))
    await waitFor(() => expect(d.fecharCaixa).toHaveBeenCalledWith('cx1', null, 0, null))
    expect(await v1.findByRole('status')).toHaveTextContent('Fechado · saldo R$ 320,00 (diferença de -R$ 10,00) · repôs R$ 50,00 · o próximo caixa começa com R$ 370,00')
  })

  it('fechar de novo um caixa antigo com reposição não repete a de antes e manda lançar suprimento; mostra com quanto o próximo começa', async () => {
    const u = userEvent.setup()
    const lista = caixas()
    lista[0].caixa = { ...lista[0].caixa!, saldo_inicial: 0, reposicao: 25, reaberto_em: '2026-12-24T17:10:00Z', motivo_reabertura: 'x' }
    lista[0].movimentos = [
      { id: 'm1', tipo: 'gasto', valor: 25, hora: '2026-12-08T11:10:00Z', descricao: 'Combustível', foto: null, aposFechamento: false },
      { id: 'm2', tipo: 'dinheiro_carlos', valor: 25, hora: '2026-12-24T17:10:00Z', descricao: 'Suprimento', foto: null, aposFechamento: false },
    ]
    d.carregarCaixasDoDia.mockResolvedValue(lista)
    render(<CaixasDoDia />)
    const v1 = within(await screen.findByRole('region', { name: 'Van 1' }))
    await u.click(v1.getByRole('button', { name: 'Conferir e fechar' }))
    expect(v1.getByText('Antes de reabrir, a reposição era de R$ 25,00. Se esse dinheiro foi para a van, lance como suprimento.')).toBeInTheDocument()
    expect(v1.getByText('O próximo caixa começa com R$ 0,00')).toBeInTheDocument()
    await u.click(v1.getByRole('button', { name: 'Fechar o caixa do dia' }))
    await waitFor(() => expect(d.fecharCaixa).toHaveBeenCalledWith('cx1', null, 0, null))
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
    expect(v1.getByLabelText('Saldo calculado: R$ 330,00')).toBeInTheDocument()
    expect(v1.getByText('Vales', { selector: 'dt' }).nextSibling).toHaveTextContent('R$ 50,00')

    await u.click(v1.getByRole('button', { name: 'Reabrir' }))
    await u.click(v1.getByRole('button', { name: 'Reabrir o caixa' }))
    // motivo opcional para o admin (Thábata 16/12): sem motivo vai um texto padrão
    await waitFor(() => expect(d.reabrirCaixa).toHaveBeenCalledWith('cx1', 'Reaberto pelo administrador'))
    await u.click(v1.getByRole('button', { name: 'Reabrir' }))
    await u.type(v1.getByLabelText('Motivo para reabrir (opcional)'), 'vale chegou depois')
    await u.click(v1.getByRole('button', { name: 'Reabrir o caixa' }))
    await waitFor(() => expect(d.reabrirCaixa).toHaveBeenCalledWith('cx1', 'vale chegou depois'))
    expect(d.carregarCaixasDoDia).toHaveBeenCalledTimes(3)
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
  it('atualiza sozinho quando a van manda algo, sem apagar o que está sendo digitado, mesmo se a van abrir o caixa', async () => {
    const u = userEvent.setup()
    render(<MemoryRouter><CaixasDoDia /></MemoryRouter>)
    let v2 = within(await screen.findByRole('region', { name: 'Van 2' }))
    await u.click(v2.getByRole('button', { name: 'Lançar na Van 2' }))
    await u.click(v2.getByRole('menuitem', { name: 'Suprimento na Van 2' }))
    await u.type(v2.getByLabelText('Observação (opcional)'), 'troco')
    d.carregarCaixasDoDia.mockResolvedValue([caixas()[0], { ...caixas()[0], vanId: 'v2', vanNome: 'Van 2' }])
    fireEvent(window, new CustomEvent(EVENTO_NOVIDADE))
    v2 = within(screen.getByRole('region', { name: 'Van 2' }))
    expect(await v2.findByLabelText('Saldo calculado: R$ 330,00')).toBeInTheDocument()
    expect(v2.getByLabelText('Observação (opcional)')).toHaveValue('troco')
  })
  it('U68: o Carlos lança gasto, recebimento e vale num dia passado, com id estável', async () => {
    const u = userEvent.setup()
    d.lancarNoCaixa.mockResolvedValue()
    render(<CaixasDoDia />)
    const v2 = within(await screen.findByRole('region', { name: 'Van 2' }))
    // van sem caixa aberto também recebe lançamento
    await u.click(v2.getByRole('button', { name: 'Lançar na Van 2' }))
    await u.click(v2.getByRole('menuitem', { name: 'Gasto na Van 2' }))
    await u.click(await v2.findByRole('combobox', { name: /Categoria/ }))
    await u.click(await v2.findByRole('option', { name: /Combustível/ }))
    await u.type(v2.getByLabelText('Valor'), '35')
    await u.click(v2.getByRole('button', { name: 'Lançar' }))
    await waitFor(() => expect(d.lancarNoCaixa).toHaveBeenCalledTimes(1))
    const [id, van, , valor, l] = d.lancarNoCaixa.mock.calls[0]
    expect(id).toMatch(/^[0-9a-f-]{36}$/)
    expect([van, valor, l]).toEqual(['v2', 35, { tipo: 'gasto', categoria: 'cat1' }])

    await u.click(v2.getByRole('button', { name: 'Lançar na Van 2' }))
    await u.click(v2.getByRole('menuitem', { name: 'Recebimento na Van 2' }))
    await u.click(await v2.findByRole('combobox', { name: /Cliente/ }))
    await u.click(await v2.findByRole('option', { name: /Priscila/ }))
    await u.click(v2.getByLabelText('do dia (avulso)'))
    await u.type(v2.getByLabelText('Valor'), '80')
    await u.click(v2.getByRole('button', { name: 'Lançar' }))
    await waitFor(() => expect(d.lancarNoCaixa).toHaveBeenCalledTimes(2))
    expect(d.lancarNoCaixa.mock.calls[1][4]).toEqual({ tipo: 'recebimento', cliente: 'c1', de: 'avulso' })

    await u.click(v2.getByRole('button', { name: 'Lançar na Van 2' }))
    await u.click(v2.getByRole('menuitem', { name: 'Vale na Van 2' }))
    await u.click(v2.getByRole('button', { name: 'Lançar' }))
    expect(await v2.findByRole('alert')).toHaveTextContent('Digite o valor.')
    await u.type(v2.getByLabelText('Valor'), '50')
    await u.click(v2.getByRole('button', { name: 'Lançar' }))
    expect(await v2.findByRole('alert')).toHaveTextContent('Escolha a pessoa.')
    expect(d.lancarNoCaixa).toHaveBeenCalledTimes(2)
  })

  it('U68: apaga gasto e recebimento do caixa aberto; vale e caixa fechado não têm "Apagar"', async () => {
    const u = userEvent.setup()
    d.apagarLancamentoCaixa.mockResolvedValue()
    vi.spyOn(window, 'confirm').mockReturnValue(true)
    const { unmount } = render(<CaixasDoDia />)
    const v1 = within(await screen.findByRole('region', { name: 'Van 1' }))
    expect(v1.queryByRole('button', { name: 'Mais: Vale · Larissa' })).not.toBeInTheDocument()
    await u.click(v1.getByRole('button', { name: 'Mais: Gasolina' }))
    await u.click(v1.getByRole('menuitem', { name: 'Apagar Gasolina' }))
    await waitFor(() => expect(d.apagarLancamentoCaixa).toHaveBeenCalledWith('m1'))
    unmount()
    d.carregarCaixasDoDia.mockResolvedValue(caixas(true))
    render(<CaixasDoDia />)
    const fechado = within(await screen.findByRole('region', { name: 'Van 1' }))
    expect(fechado.queryByRole('button', { name: /^Mais:/ })).not.toBeInTheDocument()
  })

  it('gasto sem comprovante avisa que não vai para o contador; "+ Nota" grava o número (Thábata 16/12)', async () => {
    const u = userEvent.setup()
    const lista = caixas()
    lista[0].movimentos.push({ id: 'm9', tipo: 'gasto', valor: 5, hora: '2026-12-03T15:00:00Z', descricao: 'Almoço', foto: null, nf: null, aposFechamento: false })
    d.carregarCaixasDoDia.mockResolvedValue(lista)
    d.notaGastoCaixa.mockResolvedValue()
    vi.spyOn(window, 'prompt').mockReturnValue('4521')
    render(<CaixasDoDia />)
    const v1 = within(await screen.findByRole('region', { name: 'Van 1' }))
    expect(v1.getByText(/sem comprovante \(não vai para o contador\)/)).toBeInTheDocument()
    await u.click(v1.getByRole('button', { name: 'Nota de Almoço' }))
    await waitFor(() => expect(d.notaGastoCaixa).toHaveBeenCalledWith('m9', '4521'))
  })
})
