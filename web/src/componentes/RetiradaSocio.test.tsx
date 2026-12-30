import { fireEvent, render as montar, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { ReactElement } from 'react'
import { MemoryRouter } from 'react-router'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import * as retirada from '../dados/retirada'
import type { DinheiroPrestadores, RetiradaResumo, RetiradaSaldo } from '../lib/retirada'
import RetiradaSocio from './RetiradaSocio'

vi.mock('../dados/retirada')
const MES = '2026-12-01'
const render = (e: ReactElement) => montar(<MemoryRouter>{e}</MemoryRouter>)
const dinheiro: DinheiroPrestadores = { mes: MES, desde: null, socio_id: null, saldo_anterior: 0, retirado: 0, retirado_caixa: 0, sobra: 0, anterior_prestadores: 0, sobra_prestadores: 0, anterior_caixa: 0, sobra_caixa: 0, pagamentos: [], suprimentos: [], faltam: [] }
const resumo: RetiradaResumo = {
  mes: MES, fechado: false, retirada_padrao: 750, pro_labore_padrao: 300, resultado: 2000, sugerida: 750,
  socios: [{ socio_id: 's1', nome: 'Ana', cpf: null, ativo: true, pro_labore_padrao: 300, retirada_padrao: 750, sugerida: 750,
    confirmada: { valor: 800, pro_labore: 270, distribuicao: 530, sugerida: 750, confirmado_em: '2026-12-10T12:00:00Z' } }],
  socios_pendentes: 0,
  confirmada: { valor: 800, pro_labore: 270, distribuicao: 530, sugerida: 750, confirmado_em: '2026-12-10T12:00:00Z' },
  capital_pet: 1200, capital_acumulado: 1200, meses_confirmados: 1, vans: [],
}
const saldo: RetiradaSaldo = {
  mes: MES, mes_terminou: false,
  semanas: [{ id: 'w1', nome: 'Beto', semana: '2026-12-07', livre: 90 }],
  socios: [{
    socio_id: 's1', nome: 'Ana', ativo: true, retirada_padrao: 750, sugerida: 750, saldo_anterior: -70, direito: 750,
    retirado: 800, pro_labore: 270, distribuicao: 530, pode_retirar: -120,
    saldo_desde: null, saldo_inicial: 0, da_empresa: 0, dele: 800, de_parceiro: 0, contas_dele: 0, contas_dele_lista: [], extra: 0, a_receber: -870,
    reserva: 0, reserva_usos: [],
    contas_empresa: [{ id: 'c1', descricao: 'Financiamento', valor: 400, vencimento: '2026-12-10', parcela: null, situacao: 'falta', pego_em: null }],
    lancamentos: [
      { id: 'l1', data: '2026-12-05', tipo: 'pro_labore', valor: 270, observacao: null, partes: [] },
      { id: 'l2', data: '2026-12-10', tipo: 'distribuicao', valor: 530, observacao: 'Pix', partes: [] },
    ],
    no_extrato: [{ id: 'e1', data: '2026-12-12', valor: 100, nome: 'ANA', tipo: 'distribuicao' }],
  }],
}

describe('RetiradaSocio: várias retiradas no mês com saldo (Tata 20/12)', () => {
  beforeEach(() => {
    vi.mocked(retirada.carregarRetirada).mockResolvedValue(resumo)
    vi.mocked(retirada.carregarSaldoRetirada).mockResolvedValue(saldo)
    vi.mocked(retirada.carregarDinheiroPrestadores).mockResolvedValue(dinheiro)
    vi.mocked(retirada.lancarRetirada).mockResolvedValue()
    vi.mocked(retirada.apagarRetirada).mockResolvedValue()
    vi.mocked(retirada.lancarRetiradaExtrato).mockResolvedValue('r9')
  })

  it('no extrato, falta lançar: um toque lança com o tipo escolhido', async () => {
    const u = userEvent.setup()
    render(<RetiradaSocio mes={MES} />)
    const lista = within(await screen.findByRole('list', { name: 'No extrato, falta lançar: Ana' }))
    await u.selectOptions(lista.getByLabelText('Tipo da retirada de 12/12'), 'pro_labore')
    await u.click(lista.getByRole('button', { name: 'Lançar' }))
    expect(retirada.lancarRetiradaExtrato).toHaveBeenCalledWith('e1', 's1', 'pro_labore')
  })

  it('mostra saldo anterior, direito, retirado, o que passou e as retiradas lançadas', async () => {
    render(<RetiradaSocio mes={MES} />)
    const ana = await screen.findByRole('listitem', { name: 'Ana' })
    expect(within(ana).getByText('Direito do mês (retirada padrão)')).toBeInTheDocument()
    expect(within(ana).getByText('Passou (desconta do mês seguinte)').nextSibling).toHaveTextContent('R$ 120,00')
    const t = within(within(ana).getByRole('table', { name: 'Retiradas de Ana' }))
    expect(t.getAllByRole('row')[0]).toHaveTextContent(/05\/12.*Pró-labore.*R\$\s270,00/)
    expect(t.getAllByRole('row')[1]).toHaveTextContent(/Distribuição de lucros · Pix/)
  })

  it('+ Retirada lança com data, tipo, valor e observação', async () => {
    const u = userEvent.setup()
    render(<RetiradaSocio mes={MES} />)
    const ana = await screen.findByRole('listitem', { name: 'Ana' })
    await u.click(within(ana).getByRole('button', { name: '+ Retirada' }))
    const f = within(screen.getByRole('form', { name: 'Nova retirada de Ana' }))
    await u.clear(f.getByLabelText('Data'))
    await u.type(f.getByLabelText('Data'), '2026-12-15')
    await u.selectOptions(f.getByLabelText('Tipo'), 'pro_labore')
    await u.type(f.getByLabelText('Valor'), '270')
    await u.click(f.getByRole('button', { name: 'Salvar' }))
    expect(retirada.lancarRetirada).toHaveBeenCalledWith('s1', '2026-12-15', 'pro_labore', 270, '', [])
  })

  it('tipo "Dinheiro para suprimentos" lança o valor inteiro para o caixa (Tata 30/12)', async () => {
    const u = userEvent.setup()
    vi.mocked(retirada.lancarRetirada).mockResolvedValue()
    render(<RetiradaSocio mes={MES} />)
    await u.click(await screen.findByRole('button', { name: /Retirada$/ }))
    const f = within(screen.getByRole('form'))
    await u.clear(f.getByLabelText('Data'))
    await u.type(f.getByLabelText('Data'), '2026-12-15')
    await u.selectOptions(f.getByLabelText('Tipo'), 'suprimentos')
    await u.type(f.getByLabelText('Valor'), '300')
    await u.click(f.getByRole('button', { name: 'Salvar' }))
    expect(retirada.lancarRetirada).toHaveBeenCalledWith('s1', '2026-12-15', 'distribuicao', 300, '', [{ tipo: 'caixa', descricao: 'Dinheiro em caixa', valor: 300 }])
  })

  it('separa o que é da empresa: conta que falta pegar, reserva e o que sobra para o sócio (Tata 30/12)', async () => {
    const u = userEvent.setup()
    vi.mocked(retirada.dividirRetirada).mockResolvedValue()
    render(<RetiradaSocio mes={MES} />)
    const agora = within(await screen.findByRole('region', { name: 'Para transferir agora: Ana' }))
    expect(agora.getByText('Falta pegar 1 conta').nextSibling).toHaveTextContent('R$ 400,00')
    expect(agora.getByText(/já adiantou/)).toHaveTextContent('R$ 870,00')
    expect(agora.getByText('05/12 · Pró-labore').nextSibling).toHaveTextContent('R$ 270,00')
    expect(agora.getByText('Total adiantado deste mês').nextSibling).toHaveTextContent('R$ 870,00')
    await u.click(screen.getByRole('button', { name: 'Contas da empresa na retirada de 10/12' }))
    const g = within(screen.getByRole('group', { name: 'Contas da empresa nesta retirada' }))
    await u.click(g.getByRole('checkbox', { name: /Financiamento/ }))
    await u.type(g.getByLabelText('Valor para prestadores'), '80')
    await u.type(g.getByLabelText('Valor para suprimentos'), '20')
    expect(g.getByRole('status')).toHaveTextContent('Da empresa: R$ 500,00 · Do sócio: R$ 30,00')
    await u.click(g.getByRole('button', { name: 'Salvar' }))
    expect(retirada.dividirRetirada).toHaveBeenCalledWith('l2', [
      { tipo: 'conta', lancamento_id: 'c1', descricao: 'Financiamento', valor: 400 },
      { tipo: 'reserva', descricao: 'Prestadores sem NF', valor: 80 },
      { tipo: 'caixa', descricao: 'Dinheiro em caixa', valor: 20 },
    ])
  })

  it('dinheiro para prestadores sem NF: pergunta para quem foi, desconta o suprimento e mostra a sobra (Tata 30/12)', async () => {
    const u = userEvent.setup()
    vi.mocked(retirada.usarReserva).mockResolvedValue()
    vi.mocked(retirada.carregarDinheiroPrestadores).mockResolvedValue({ ...dinheiro, desde: '2026-12-02', socio_id: 's1', retirado: 550, retirado_caixa: 90, sobra: 290, sobra_prestadores: 250, sobra_caixa: 40,
      pagamentos: [{ id: 'p1', data: '2026-12-10', descricao: 'Caio · semana de 30/11', valor: 200 }, { id: 'p2', data: '2026-12-10', descricao: 'Caio · semana de 07/12', valor: 100 }],
      suprimentos: [{ id: 'm1', data: '2026-12-06', van: 'Van 1', valor: 50 }],
      faltam: [{ id: 'w2', nome: 'Beto', semana: '2026-12-07', livre: 90 }, { id: 'w1', nome: 'Beto', semana: '2026-11-30', livre: 60 }] })
    render(<RetiradaSocio mes={MES} />)
    const d = within(await screen.findByRole('region', { name: 'Prestadores sem NF' }))
    const cx = within(screen.getByRole('region', { name: 'Dinheiro em caixa' }))
    expect(cx.getByText('Suprimentos das vans (automático)').nextSibling).toHaveTextContent('− R$ 50,00')
    expect(d.getByText('Caio · 2 semanas').nextSibling).toHaveTextContent('− R$ 300,00')
    expect(d.getByText('Sobrou dos prestadores').nextSibling).toHaveTextContent('R$ 250,00')
    expect(cx.getByText('Tem em caixa').nextSibling).toHaveTextContent('R$ 40,00')
    expect(d.getByText(/2 semanas, /)).toHaveTextContent('R$ 150,00')
    await u.clear(d.getByLabelText('Valor'))
    await u.type(d.getByLabelText('Valor'), '100')
    await u.click(d.getByRole('button', { name: 'Confirmar Beto · dezembro' }))
    expect(vi.mocked(retirada.usarReserva).mock.calls.map(([s, , c]) => [s, c])).toEqual([
      ['s1', { semana: 'w1', valor: 60 }], ['s1', { semana: 'w2', valor: 40 }]])
    // na retirada do sócio, nenhum nome de prestador
    await u.click(screen.getByRole('button', { name: '+ Retirada' }))
    const f = within(screen.getByRole('form', { name: 'Nova retirada de Ana' }))
    expect(f.queryByText(/Beto/)).not.toBeInTheDocument()
    expect(f.getByText(/Ana já tem R\$ 40,00 em caixa/)).toBeInTheDocument()
  })

  it('separa por mês as contas que ainda faltam pegar (Tata 30/12)', async () => {
    const base = await retirada.carregarSaldoRetirada(MES)
    const conta = base.socios[0].contas_empresa[0]
    vi.mocked(retirada.carregarSaldoRetirada).mockResolvedValue({ ...base, socios: base.socios.map((s) => ({ ...s,
      contas_empresa: [{ ...conta, mes: MES }, { ...conta, id: 'c0', vencimento: '2026-11-10', mes: '2026-11-01' }] })) })
    render(<RetiradaSocio mes={MES} />)
    expect(within(await screen.findByRole('list', { name: /Contas de novembro/ })).getAllByRole('listitem')).toHaveLength(1)
    expect(screen.getByText(/De novembro.*ainda não marcadas em uma retirada/)).toBeInTheDocument()
    expect(within(screen.getByRole('list', { name: /Contas de dezembro/ })).getAllByRole('listitem')).toHaveLength(1)
  })

  it('o que o parceiro deposita vem sozinho do relatório: sem lançar nem apagar (Tata 30/12)', async () => {
    const u = userEvent.setup()
    const base = await retirada.carregarSaldoRetirada(MES)
    vi.mocked(retirada.carregarSaldoRetirada).mockResolvedValue({ ...base, socios: base.socios.map((s) => ({ ...s, de_parceiro: 90,
      lancamentos: [{ id: 'lp', data: MES.slice(0, 8) + '28', tipo: 'distribuicao' as const, valor: 90, observacao: null, partes: [], parceiro: 'Beto', automatico: true }] })) })
    render(<RetiradaSocio mes={MES} />)
    const linha = within((await screen.findByText('Beto deposita direto para Ana (total do relatório do mês)')).closest('tr')!)
    expect(linha.getByText('automático')).toBeInTheDocument()
    expect(linha.queryByRole('button')).not.toBeInTheDocument()
    await u.click(screen.getByRole('button', { name: '+ Retirada' }))
    expect(screen.queryByRole('option', { name: /depositou direto/ })).not.toBeInTheDocument()
  })

  it('mostra quanto completa a retirada do mês anterior e quanto dá para pegar no total (Tata 30/12)', async () => {
    vi.mocked(retirada.carregarRetirada).mockImplementation(async (m) => ({ ...resumo, mes: m, resultado: 1000 }))
    const s = { ...saldo.socios[0], saldo_anterior: 300, a_receber: 250, dele: 50, retirado: 50 }
    vi.mocked(retirada.carregarSaldoRetirada).mockResolvedValue({ ...saldo, socios: [s] })
    vi.mocked(retirada.definirRetiradaExtra).mockResolvedValue()
    render(<RetiradaSocio mes={MES} />)
    const a = within(await screen.findByRole('region', { name: 'Para transferir agora: Ana' }))
    expect((await a.findByText('Pegando R$ 750,00')).nextSibling).toHaveTextContent('R$ 250,00')
    expect(a.getByText('Pegando R$ 1.000,00 (resultado todo)').nextSibling).toHaveTextContent('R$ 500,00') // 250 + (1.000 − 750)
    expect(a.getByText('Falta pegar 1 conta').nextSibling).toHaveTextContent('R$ 400,00') // separada, sem somar
    // escolher o resultado todo grava a diferença como retirada extra do mês anterior: o saldo sobe e não desconta deste mês
    expect(a.getByRole('radio', { name: /Pegando R\$ 750,00/ })).toBeChecked()
    fireEvent.click(a.getByRole('radio', { name: /resultado todo/ }))
    await waitFor(() => expect(retirada.definirRetiradaExtra).toHaveBeenCalledWith('s1', '2026-11-01', 250))
  })

  it('com o resultado todo escolhido: a opção fica marcada e o que pode retirar diz de que mês é (Tata 30/12)', async () => {
    vi.mocked(retirada.carregarRetirada).mockImplementation(async (m) => ({ ...resumo, mes: m, resultado: 1000 }))
    const s = { ...saldo.socios[0], saldo_anterior: 550, a_receber: 500, dele: 50, retirado: 50, pode_retirar: 1250 }
    vi.mocked(retirada.carregarSaldoRetirada).mockImplementation(async (m) => ({ ...saldo, mes: m, socios: [m === MES ? s : { ...s, extra: 250 }] }))
    render(<RetiradaSocio mes={MES} />)
    const opcao = await screen.findByRole('radio', { name: /resultado todo/ })
    expect(opcao).toBeChecked()
    expect(opcao.closest('label')).toHaveTextContent('R$ 500,00')
    expect(screen.getByRole('radio', { name: /Pegando R\$ 750,00/ }).closest('label')).toHaveTextContent('R$ 250,00')
    expect(screen.getByText('R$ 500,00 de novembro + R$ 750,00 de dezembro')).toBeInTheDocument()
  })

  it('pegou a mais no mês em andamento: um toque não desconta do direito do mês (Tata 30/12)', async () => {
    const u = userEvent.setup()
    vi.mocked(retirada.definirRetiradaExtra).mockResolvedValue()
    render(<RetiradaSocio mes={MES} />)
    await u.click(await screen.findByText('Ver a conta'))
    await u.click(screen.getByRole('button', { name: 'Pegou a mais: não descontar de dezembro' }))
    expect(retirada.definirRetiradaExtra).toHaveBeenCalledWith('s1', MES, 870)
  })

  it('saldo inicial só no começo da conta; nos outros meses some (Tata 30/12)', async () => {
    const com = (desde: string) => ({ ...saldo, socios: [{ ...saldo.socios[0], saldo_desde: desde, saldo_inicial: 100 }] })
    vi.mocked(retirada.carregarSaldoRetirada).mockResolvedValue(com('2026-11-01'))
    const { unmount } = render(<RetiradaSocio mes={MES} />)
    expect(await screen.findByRole('button', { name: 'Mudar saldo inicial' })).toBeInTheDocument()
    unmount()
    vi.mocked(retirada.carregarSaldoRetirada).mockResolvedValue(com('2026-10-01'))
    render(<RetiradaSocio mes={MES} />)
    await screen.findByRole('region', { name: 'Para transferir agora: Ana' })
    expect(screen.queryByRole('button', { name: 'Mudar saldo inicial' })).toBeNull()
  })

  it('passou do direito: um toque vira retirada extra', async () => {
    const u = userEvent.setup()
    vi.mocked(retirada.definirRetiradaExtra).mockResolvedValue()
    render(<RetiradaSocio mes={MES} />)
    await u.click(await screen.findByRole('button', { name: 'É retirada extra: não descontar' }))
    expect(retirada.definirRetiradaExtra).toHaveBeenCalledWith('s1', MES, 120)
  })

  it('apagar pede confirmação', async () => {
    const u = userEvent.setup()
    render(<RetiradaSocio mes={MES} />)
    const ana = await screen.findByRole('listitem', { name: 'Ana' })
    const linha = within(ana).getAllByRole('row')[0]
    await u.click(within(linha).getByRole('button', { name: 'Apagar' }))
    expect(retirada.apagarRetirada).not.toHaveBeenCalled()
    await u.click(within(linha).getAllByRole('button', { name: 'Apagar' })[0])
    expect(retirada.apagarRetirada).toHaveBeenCalledWith('l1')
  })
})
