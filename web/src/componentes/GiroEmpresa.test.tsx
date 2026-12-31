import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import * as dados from '../dados/giro'
import type { FotoGiro, GiroEmpresa as Giro } from '../dados/giro'
import { definirRetiradaExtra } from '../dados/retirada'
import GiroEmpresa from './GiroEmpresa'

vi.mock('../dados/giro')
vi.mock('../dados/retirada')
const d = vi.mocked(dados)

const foto = (mes: string, saldo: number | null, giro: number | null, extra: Partial<FotoGiro> = {}): FotoGiro => ({
  mes, saldo_conta: saldo, caixa_vans: 110, a_receber: 260, clientes_devendo: 2, atendimentos_sem_fatura: 0,
  a_pagar: { contas: 150, cartao: 300, prestadores: 130, multas: 50, credito_clientes: 20, reservas: 170, total: 820 }, giro, ...extra,
})
const giro = (g: Partial<Giro> = {}): Giro => ({
  mes: '2026-12-01', mes_terminou: true, atual: foto('2026-12-01', 1000, 610), anterior: foto('2026-11-01', 500, 180), variacao: 430, ...g,
})
/** janeiro contra dezembro: o primeiro mês que tem comparação */
const giroJan = (g: Partial<Giro> = {}): Giro => giro({ mes: '2027-01-01', atual: foto('2027-01-01', 1000, 610), anterior: foto('2026-12-01', 500, 180), ...g })
const abrir = (mes = '2026-12-01') => render(<MemoryRouter><GiroEmpresa mes={mes} /></MemoryRouter>)

beforeEach(() => {
  vi.resetAllMocks()
  d.carregarHistoricoGiro.mockResolvedValue([])
})

describe('giro da empresa (U30)', () => {
  it('mostra saldo, a receber, a pagar e giro só do mês escolhido, sem comparar (Tata 31/12)', async () => {
    d.carregarGiro.mockResolvedValue(giroJan())
    abrir('2027-01-01')
    expect(await screen.findByRole('columnheader', { name: 'janeiro' })).toBeInTheDocument()
    expect(d.carregarGiro).toHaveBeenCalledWith('2027-01-01')
    expect(screen.queryByRole('columnheader', { name: 'dezembro' })).toBeNull()
    expect(screen.queryByText(/cresceu/)).toBeNull()
    expect(screen.getByText('Semanas de prestadores em aberto', { exact: false })).toBeInTheDocument()
    expect(screen.getByText(/crédito de clientes/i)).toBeInTheDocument()
    expect(screen.getByText(/reservas de férias dos prestadores/i)).toBeInTheDocument()
    expect(screen.getByText(/dinheiro em caixa nas vans/i)).toBeInTheDocument()
    expect(screen.getAllByText('R$ 1.000,00').length).toBe(2) // saldo da conta: no quadro e na tabela, sem somar o dinheiro
    expect(screen.getAllByText('R$ 610,00').length).toBeGreaterThan(0)
  })

  it('despesas dos meses seguintes separadas em Boleto e Cartão, com o mês a mês (Tata 30/12)', async () => {
    const a = foto('2026-12-01', 1000, 610)
    a.a_pagar = { ...a.a_pagar, contas: 0, cartao: 0, boleto_seguintes: 175, cartao_seguintes: 540, meses_seguintes: [
      { mes: '2027-01-01', boleto: 150, cartao: 300 }, { mes: '2027-02-01', boleto: 25, cartao: 240 }] }
    const ant = foto('2026-11-01', 500, 180)
    ant.a_pagar = { ...ant.a_pagar, contas: 0, cartao: 0 }
    d.carregarGiro.mockResolvedValue(giro({ atual: a, anterior: ant }))
    abrir()
    expect((await screen.findByText(/meses seguintes: Boleto/)).closest('tr')).toHaveTextContent('R$ 175,00')
    expect(screen.getByText(/meses seguintes: Cartão/).closest('tr')).toHaveTextContent('R$ 540,00')
    expect(screen.queryByText(/vencida/)).toBeNull()
    const jan = screen.getByRole('link', { name: 'jan/27' })
    expect(jan).toHaveAttribute('href', '/admin/despesas?mes=2027-01')
    expect(jan.closest('tr')).toHaveTextContent('R$ 450,00')
  })

  it('dezembro/2026 não mostra novembro nem compara com ele (Tata 31/12)', async () => {
    const a = foto('2026-12-01', 1000, 610)
    a.a_pagar = { ...a.a_pagar, contas: 0 }
    const ant = foto('2026-11-01', -110, -10000)
    ant.a_pagar = { ...ant.a_pagar, contas: 177 }
    d.carregarGiro.mockResolvedValue(giro({ atual: a, anterior: ant }))
    d.carregarHistoricoGiro.mockResolvedValue([{ ...a, mes_terminou: true, variacao: 430 }])
    abrir()
    expect(await screen.findByText(/comparação entre os meses começa em janeiro de 2027/)).toBeInTheDocument()
    expect(await screen.findByRole('columnheader', { name: 'dezembro' })).toBeInTheDocument()
    expect(screen.queryByRole('columnheader', { name: 'novembro' })).toBeNull()
    expect(screen.queryByText(/contas vencidas sem pagar/i)).toBeNull()
    expect(screen.getByRole('table', { name: 'Histórico do giro' })).not.toHaveTextContent('430,00')
  })

  it('novembro/2026 mostra só o saldo da conta', async () => {
    d.carregarGiro.mockResolvedValue(giro({ mes: '2026-11-01', atual: foto('2026-11-01', -110, -10000), anterior: foto('2026-10-01', null, null), variacao: null }))
    abrir('2026-11-01')
    expect(await screen.findByLabelText(/saldo da conta em 30\/11/i)).toBeInTheDocument()
    expect(screen.queryByText(/de onde vem o giro/i)).toBeNull()
  })

  it('sem saldo digitado pede o saldo; aviso de atendimento sem fatura', async () => {
    d.carregarGiro.mockResolvedValue(giro({ atual: foto('2026-12-01', null, null), variacao: null }))
    const { unmount } = abrir()
    expect(await screen.findByText(/digite o saldo da conta no fim de dezembro/i)).toBeInTheDocument()
    unmount()
    d.carregarGiro.mockResolvedValue(giroJan({ atual: foto('2027-01-01', 1000, 610, { atendimentos_sem_fatura: 3 }) }))
    abrir('2027-01-01')
    expect(await screen.findByText(/3 atendimentos finalizados/)).toBeInTheDocument()
  })

  it('com o extrato importado mostra o saldo do extrato e não pede para digitar (U31)', async () => {
    d.carregarGiro.mockResolvedValue(giro({ atual: foto('2026-12-01', 1500, 1110, { saldo_extrato: { saldo: 1500, data: '2026-12-30' } }) }))
    abrir()
    expect(await screen.findByText(/saldo do extrato de 30\/12/)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /gravar saldo|corrigir saldo/i })).toBeNull()
  })

  it('grava o saldo (negativo também) e recarrega', async () => {
    d.carregarGiro.mockResolvedValue(giro({ atual: foto('2026-12-01', null, null), variacao: null }))
    d.definirSaldoConta.mockResolvedValue(giro())
    abrir()
    const campo = await screen.findByLabelText(/saldo da conta em 31\/12/i)
    fireEvent.change(campo, { target: { value: '-1.234,50' } })
    fireEvent.click(screen.getByRole('button', { name: /gravar saldo/i }))
    await waitFor(() => expect(d.definirSaldoConta).toHaveBeenCalledWith('2026-12-01', -1234.5))
    await waitFor(() => expect(d.carregarGiro).toHaveBeenCalledTimes(2))
    await waitFor(() => expect(d.carregarHistoricoGiro).toHaveBeenCalledTimes(2))
  })

  it('histórico do giro: de dezembro/2026 até o mês, do mais novo ao mais antigo', async () => {
    d.carregarGiro.mockResolvedValue(giro({ mes: '2027-01-01' }))
    d.carregarHistoricoGiro.mockResolvedValue([
      { ...foto('2026-12-01', 1000, 610), mes_terminou: true, variacao: null },
      { ...foto('2027-01-01', null, null), mes_terminou: false, variacao: null },
    ])
    render(<MemoryRouter><GiroEmpresa mes="2027-01-01" /></MemoryRouter>)
    const tabela = await screen.findByRole('table', { name: 'Histórico do giro' })
    expect(d.carregarHistoricoGiro).toHaveBeenCalledWith('2026-12-01', '2027-01-01')
    const linhas = tabela.querySelectorAll('tbody tr')
    expect(linhas[0].textContent).toMatch(/jan\/27 \(em andamento\).*saldo não digitado/)
    expect(linhas[1].textContent).toMatch(/dez\/26.*R\$ 610,00/)
    expect(screen.getByText('Falta o saldo da conta de janeiro para comparar janeiro com dezembro.')).toBeInTheDocument()
  })

  it.each([[430, 'Em janeiro, a empresa cresceu R$ 430,00 contra dezembro.'], [-50, 'Em janeiro, a empresa diminuiu R$ 50,00 contra dezembro.'],
    [0, 'Em janeiro, a empresa ficou igual a dezembro.']])('o histórico diz como ficou contra o mês anterior (%s)', async (variacao, texto) => {
    d.carregarGiro.mockResolvedValue(giroJan())
    d.carregarHistoricoGiro.mockResolvedValue([
      { ...foto('2026-12-01', 1000, 610), mes_terminou: true, variacao: null },
      { ...foto('2027-01-01', 1000, 610 + variacao), mes_terminou: true, variacao },
    ])
    abrir('2027-01-01')
    expect(await screen.findByText((_, e) => e?.tagName === 'P' && e.textContent?.replace(/\u00a0/g, ' ') === texto)).toBeInTheDocument()
  })

  const socio = { socio_id: 's1', nome: 'Carlos Silva', saldo_anterior: 100, direito: 1500, extra: 0, contas: 50, pegou: 1050, falta: 500, passa: 400 }
  it('falta o sócio receber: linha no giro, a conta e a escolha do resultado todo (Tata 31/12)', async () => {
    d.carregarGiro.mockResolvedValue(giro({ atual: foto('2026-12-01', 1000, 110, { socios: [socio], parceiro_socio: 90 }) }))
    abrir()
    expect((await screen.findByText(/Falta Carlos receber/, { selector: 'td' })).closest('tr')).toHaveTextContent('R$ 500,00')
    expect(screen.getByText(/vai direto para o sócio/).closest('tr')).toHaveTextContent('R$ 90,00')
    expect(screen.getByText('Carlos já pegou').closest('div')).toHaveTextContent('-R$ 1.050,00')
    expect(screen.getByRole('radio', { name: /retirada prevista \(R\$ 1\.500,00\).*falta R\$ 500,00/ })).toBeChecked()
    fireEvent.click(screen.getByRole('radio', { name: /resultado todo \(R\$ 1\.900,00\).*falta R\$ 900,00/ }))
    await waitFor(() => expect(definirRetiradaExtra).toHaveBeenCalledWith('s1', '2026-12-01', 400))
    await waitFor(() => expect(d.carregarGiro).toHaveBeenCalledTimes(2))
  })

  it('sócio que pegou a mais conta zero no giro; escolha antiga pede para marcar de novo', async () => {
    d.carregarGiro.mockResolvedValue(giro({ atual: foto('2026-12-01', 1000, 610, { socios: [{ ...socio, extra: 300, falta: -20 }] }) }))
    abrir()
    expect((await screen.findByText(/Falta Carlos receber/, { selector: 'td' })).closest('tr')).toHaveTextContent('R$ 0,00')
    expect(screen.getByText(/Pegou a mais \(desconta/).closest('div')).toHaveTextContent('R$ 20,00')
    expect(screen.getByText(/Marque de novo/)).toBeInTheDocument()
  })
})
