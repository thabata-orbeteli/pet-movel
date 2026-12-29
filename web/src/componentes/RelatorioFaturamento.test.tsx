import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import * as fechamento from '../dados/fechamento'
import * as relatorios from '../dados/relatorios'
import { pdfFaturamento } from '../lib/faturamentoClientes'
import * as planilha from '../lib/planilha'
import RelatorioFaturamento from './RelatorioFaturamento'

vi.mock('../dados/fechamento')
vi.mock('../dados/relatorios')
vi.mock('../lib/planilha', async (orig) => ({ ...(await orig<typeof planilha>()), baixarPlanilha: vi.fn(), baixarArquivo: vi.fn() }))
vi.mock('../lib/van', async (orig) => ({ ...(await orig<object>()), hojeSP: () => '2026-12-21' }))

const base = { torre: null, apto: null, rua: null, numero: null, bairro: null, cidade: null, empresa_nome: null, condominio: null }
const cli = (id: string, p: Partial<relatorios.FaturamentoCliente>): relatorios.FaturamentoCliente => ({
  cliente_id: id, fatura_id: `f${id}`, atendimentos: 1, valor: 100, sem_preco: 0, em_aberto: 0, a_conferir: false, situacao: 'pago',
  cliente: { ...base, nome: id }, ...p,
})
const lista = [
  cli('1', { valor: 600, cliente: { ...base, nome: 'Priscila', torre: 'L', apto: '622', condominio: { nome: 'Swiss Park', bairro: null, cidade: null } } }),
  cli('2', { valor: 320.5, situacao: 'parte', em_aberto: 120.5, a_conferir: true, cliente: { ...base, nome: 'Márcia', bairro: 'Vila Assunção' } }),
  cli('3', { valor: 90, situacao: 'aberto', em_aberto: 170 }),
]
const texto = (b: Uint8Array) => Array.from(b, (c) => String.fromCharCode(c)).join('')

describe('Faturamento por cliente (Tata 21/12)', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.mocked(fechamento.atualizarFaturas).mockResolvedValue(null)
    vi.mocked(relatorios.carregarFaturamentoClientes).mockImplementation(async (mes) => ({ mes, clientes: mes === '2026-12-01' ? lista : [] }))
  })
  const abrir = async () => {
    render(<MemoryRouter><RelatorioFaturamento mes="2026-12-01" /></MemoryRouter>)
    return screen.findByRole('table', { name: 'Faturamento por cliente' })
  }

  it('nome com o endereço da Agenda, valor, situação e o que falta, na ordem do banco', async () => {
    const linhas = within(await abrir()).getAllByRole('row').slice(1).map((l) => l.textContent)
    expect(linhas).toEqual([
      'Swiss Park L 622 · PriscilaR$ 600,00Pago—',
      'Vila Assunção · MárciaR$ 320,50Pago em parte, a conferirfalta R$ 120,50R$ 120,50',
      '3R$ 90,00Não pagofalta R$ 170,00R$ 170,00',
    ])
    expect(fechamento.atualizarFaturas).toHaveBeenCalledWith('2026-12-01', '2026-12-01')
    expect(screen.getByRole('listitem', { name: 'Faturamento' })).toHaveTextContent('R$ 1.010,50')
    expect(screen.getByRole('listitem', { name: 'Já pagaram' })).toHaveTextContent('1 de 3')
    expect(screen.getByRole('listitem', { name: 'Falta receber' })).toHaveTextContent('R$ 290,50')
  })

  it('serviço sem preço: "Falta pôr preço", fora dos pagos na tela, no filtro, na planilha e no PDF (U125)', async () => {
    vi.mocked(relatorios.carregarFaturamentoClientes).mockResolvedValue({ mes: '2026-12-01', clientes: [cli('1', {}), cli('2', { valor: 0, sem_preco: 1 })] })
    const linhas = within(await abrir()).getAllByRole('row').slice(1).map((l) => l.textContent)
    expect(linhas[1]).toContain('Falta pôr preço')
    expect(linhas[1]).not.toContain('Pago')
    expect(screen.getByRole('listitem', { name: 'Já pagaram' })).toHaveTextContent('1 de 2')
    expect(screen.getByRole('button', { name: 'Já pagos · 1' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Em aberto · 1' })).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: /Baixar planilha/ }))
    const abas = vi.mocked(planilha.baixarPlanilha).mock.calls[0][1]
    expect(abas[0].linhas[1][2]).toBe('Falta pôr preço')
    expect(abas[0].linhas.at(-1)![2]).toBe('1 de 2 pagos')
    const pdf = texto(pdfFaturamento([cli('2', { valor: 0, sem_preco: 1 })], '2026-12-01', '2026-12-21', 'X', 'todos'))
    expect(pdf).toContain('0 de 1 pagos')
    expect(pdf).toMatch(/Falta p.{1,4}r pre/)
  })

  it('baixa em Excel e em PDF com a data do dia no nome', async () => {
    await abrir()
    await userEvent.click(screen.getByRole('button', { name: /Baixar planilha/ }))
    const [nome, abas] = vi.mocked(planilha.baixarPlanilha).mock.calls[0]
    expect(nome).toBe('Relatório Faturamento por cliente dezembro de 2026 posição de 21-12-2026.xlsx')
    expect(abas[0].linhas[0]).toEqual(['Swiss Park L 622 · Priscila', { reais: 600 }, 'Pago', { reais: 0 }])
    expect(abas[0].linhas.at(-1)).toEqual(['Total', { reais: 1010.5 }, '1 de 3 pagos', { reais: 290.5 }])
    await userEvent.click(screen.getByRole('button', { name: /Baixar PDF/ }))
    expect(vi.mocked(planilha.baixarArquivo).mock.calls[0][0]).toBe('Relatório Faturamento por cliente dezembro de 2026 posição de 21-12-2026.pdf')
  })

  it('filtro Todos, Já pagos e Em aberto vale para a tabela e para os arquivos (Tata 21/12)', async () => {
    const tabela = await abrir()
    const nomes = () => within(tabela).getAllByRole('link').map((l) => l.textContent)
    expect(nomes()).toHaveLength(3)
    await userEvent.click(screen.getByRole('button', { name: 'Já pagos · 1' }))
    expect(nomes()).toEqual(['Swiss Park L 622 · Priscila'])
    await userEvent.click(screen.getByRole('button', { name: 'Em aberto · 2' }))
    expect(nomes()).toEqual(['Vila Assunção · Márcia', '3'])
    // os números do alto continuam do mês inteiro
    expect(screen.getByRole('listitem', { name: 'Já pagaram' })).toHaveTextContent('1 de 3')
    await userEvent.click(screen.getByRole('button', { name: /Baixar planilha/ }))
    const [nome, abas] = vi.mocked(planilha.baixarPlanilha).mock.calls[0]
    expect(nome).toBe('Relatório Faturamento por cliente dezembro de 2026 em aberto posição de 21-12-2026.xlsx')
    expect(abas[0].linhas).toHaveLength(3)
    expect(abas[0].linhas.at(-1)).toEqual(['Total', { reais: 410.5 }, '2 clientes', { reais: 290.5 }])
    await userEvent.click(screen.getByRole('button', { name: /Baixar PDF/ }))
    const pdf = texto(vi.mocked(planilha.baixarArquivo).mock.calls[0][1])
    expect(pdf).toContain('em aberto')
    expect(pdf).not.toContain('Priscila')
  })

  it('ordena pelo nome do cliente ou pelo valor, e os arquivos seguem a ordem (Tata 21/12)', async () => {
    const tabela = await abrir()
    const nomes = () => within(tabela).getAllByRole('link').map((l) => l.textContent)
    const P = 'Swiss Park L 622 · Priscila'
    const M = 'Vila Assunção · Márcia'
    expect(nomes()).toEqual([P, M, '3'])
    expect(within(tabela).getByRole('columnheader', { name: /Valor no mês/ })).toHaveAttribute('aria-sort', 'descending')
    await userEvent.click(within(tabela).getByRole('button', { name: /Valor no mês/ }))
    expect(nomes()).toEqual(['3', M, P])
    await userEvent.click(within(tabela).getByRole('button', { name: /Cliente/ }))
    expect(nomes()).toEqual(['3', M, P]) // Márcia antes de Priscila: vale o nome, não o endereço
    await userEvent.click(within(tabela).getByRole('button', { name: /Cliente/ }))
    expect(nomes()).toEqual([P, M, '3'])
    await userEvent.click(within(tabela).getByRole('button', { name: /Cliente/ }))
    await userEvent.click(screen.getByRole('button', { name: /Baixar planilha/ }))
    expect(vi.mocked(planilha.baixarPlanilha).mock.calls[0][1][0].linhas.map((l) => l[0])).toEqual(['3', M, P, 'Total'])
    await userEvent.click(screen.getByRole('button', { name: /Baixar PDF/ }))
    const pdf = texto(vi.mocked(planilha.baixarArquivo).mock.calls[0][1])
    expect(pdf.indexOf('rcia')).toBeLessThan(pdf.indexOf('Priscila'))
  })

  it('PDF com muitos clientes: várias páginas, todos os clientes e o índice de objetos certo', () => {
    const muitos = Array.from({ length: 130 }, (_, i) => cli(`Cliente ${i}`, {}))
    const pdf = texto(pdfFaturamento(muitos, '2026-12-01', '2026-12-21', 'Studio', 'todos'))
    expect(pdf).toContain('/Count 4')
    expect(pdf).toContain('4 de 4')
    for (let i = 0; i < 130; i++) expect(pdf).toContain(`(Cliente ${i})`)
    const xref = Number(/startxref\n(\d+)/.exec(pdf)![1])
    const posicoes = pdf.slice(xref).split('\n').slice(3).filter((l) => l.endsWith(' n ')).map((l) => Number(l.slice(0, 10)))
    posicoes.forEach((p, i) => expect(pdf.slice(p).startsWith(`${i + 1} 0 obj`)).toBe(true))
  })

  it('avisa quando as faturas não puderam ser atualizadas; mês vazio não oferece download', async () => {
    vi.mocked(fechamento.atualizarFaturas).mockResolvedValue('Gere antes')
    vi.mocked(relatorios.carregarFaturamentoClientes).mockImplementation(async (mes) => ({ mes, clientes: [] }))
    render(<MemoryRouter><RelatorioFaturamento mes="2026-12-01" /></MemoryRouter>)
    expect(await screen.findByText('Nenhum atendimento finalizado no mês.')).toBeInTheDocument()
    expect(screen.getByRole('status')).toHaveTextContent('Faturas não atualizadas: Gere antes')
    expect(screen.queryByRole('button', { name: /Baixar/ })).not.toBeInTheDocument()
  })
})
