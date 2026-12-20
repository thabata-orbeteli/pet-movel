import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import * as dados from '../dados/relatorios'
import * as contasPagar from '../dados/contasPagar'
import * as planilha from '../lib/planilha'
import { abasClientes, ordenarPrestadores, variacao } from '../lib/relatorios'
import Relatorios from './Relatorios'

vi.mock('../dados/relatorios')
vi.mock('../dados/contasPagar')
vi.mock('../dados/parcerias', () => ({
  listarParceiros: async () => [], carregarReceitasParcerias: async () => [],
}))
vi.mock('../lib/planilha', async (orig) => ({ ...(await orig<typeof planilha>()), baixarPlanilha: vi.fn() }))
const d = vi.mocked(dados)

const num = (mes: string, p: Partial<dados.NumerosMes>): dados.NumerosMes => ({
  mes, faturamento: 0, visitas: 0, atendimentos: 0, pets_atendidos: 0, clientes_ativos: 0, media_por_cliente: null, em_aberto: null, ...p,
})
const linhaVan = (nome: string, p: Partial<dados.LinhaResultado>) => ({
  nome, visitas: 0, atendimentos: 0, faturamento: 0, despesas_van: 0, prestadores: 0, margem: 0, receitas: 0, rateio: 0, das: 0,
  reservas: 0, resultado: 0, ...p,
})
const prest = (p: Partial<dados.LinhaPrestador> & { nome: string }): dados.LinhaPrestador => ({
  prestador_id: p.nome, funcao: 'banhista', dias: 0, atendimentos: 0, pets: 0, pets_por_dia: null, intervalo_min: null,
  espera_entregar_min: null, espera_buscar_min: null, tempo_servico_min: null, tempo_servico_n: null, tosas: 0, recados: 0, problemas: 0, ...p,
})

function cheio(mes = '2026-12-01'): dados.Relatorios {
  return {
    geral: {
      mes,
      atual: num(mes, { faturamento: 235, visitas: 2, atendimentos: 3, pets_atendidos: 3, clientes_ativos: 3, media_por_cliente: 78.33, em_aberto: 295 }),
      anterior: num('2026-11-01', { faturamento: 300, visitas: 2, atendimentos: 1, pets_atendidos: 1, clientes_ativos: 1, media_por_cliente: 60, em_aberto: 60 }),
    },
    procedimentos: [
      { servico_id: 's1', servico: 'Banho', quantidade: 3, por_porte: { P: 1, M: 1, G: 1 }, por_van: [{ van_id: 'v1', van: 'Van 1', quantidade: 2 }, { van_id: 'v2', van: 'Van 2', quantidade: 1 }] },
      { servico_id: 's2', servico: 'Hidratação', quantidade: 1, por_porte: { P: 1, M: 0, G: 0 }, por_van: [{ van_id: 'v1', van: 'Van 1', quantidade: 1 }] },
    ],
    clientes: {
      mes, referencia: '2026-12-31',
      novos: [{ cliente_id: 'c1', nome: 'Ana', primeiro: '2026-12-02' }],
      pararam: [{ cliente_id: 'c3', nome: 'Cris', ultimo: '2026-09-15', dias: 107 }],
      frequencias: { semanal: 2, quinzenal: 0, mensal: 0, avulso: 1 },
      condominios: [
        { chave: 'complexo:Domo', condominio_id: null, complexo: 'Domo', nome: 'Domo', clientes: 3,
          condominios: [{ condominio_id: 'd1', nome: 'Domo Life', clientes: 2 }, { condominio_id: 'd2', nome: 'Domo Prime', clientes: 1 }] },
        { chave: 'cd', condominio_id: 'cd', complexo: null, nome: 'Swiss Park', clientes: 2,
          condominios: [{ condominio_id: 'cd', nome: 'Swiss Park', clientes: 2 }] },
      ],
      maiores_faturas: [{ fatura_id: 'f1', cliente_id: 'c1', nome: 'Ana', total: 135 }],
      esperam_entregar: [{ cliente_id: 'c1', nome: 'Ana', minutos: 30, n: 1 }],
      esperam_buscar: [],
    },
    resultado: {
      mes, fechado: false,
      vans: [{ ...linhaVan('Van 1', { atendimentos: 2, faturamento: 165, margem: 100, resultado: 80, rateio: 20 }), van_id: 'v1', ativa: true }],
      total: { ...linhaVan('', { atendimentos: 2, faturamento: 165, margem: 100, resultado: 80, rateio: 20 }) },
    },
    fluxo: { mes, recebido: 1000, receitas_avulsas: 50, despesas: 300, gastos_caixa: 25, prestadores: 600, vales: 40,
      entradas: 1050, saidas: 965, saldo: 85 },
    nf: {
      mes, semanas: [{ semana: '2026-11-23', pagas: 0 }, { semana: '2026-11-30', pagas: 2 }],
      pessoas: [
        { prestador_id: 'j', nome: 'José Bispo', funcao: 'tosador', forma_pagamento: 'hora', semana: 3687.05, comissoes: 2550,
          extra: 0, correcoes: 0, ajuste: -15, total: 6222.05, semanas_pagas: ['2026-11-02', '2026-11-09', '2026-11-16', '2026-11-23'] },
        { prestador_id: 'a', nome: 'Angela Souza', funcao: 'banhista', forma_pagamento: 'diaria', semana: 450, comissoes: 40,
          extra: 20, correcoes: 10, ajuste: 0, total: 520, semanas_pagas: ['2026-11-30'] },
      ],
    },
    prestadores: [
      prest({ nome: 'Angela', dias: 2, atendimentos: 3, pets: 4, pets_por_dia: 2, tempo_servico_min: 55, tempo_servico_n: 2, tosas: 1, problemas: 1 }),
      prest({ nome: 'Rui', funcao: 'motorista', dias: 3, atendimentos: 3, pets: 6, pets_por_dia: 2 }),
      prest({ prestador_id: 'z', nome: 'Zeca', funcao: 'tosador', dias: 3, atendimentos: 3, pets: 6, pets_por_dia: 2 }),
    ],
    duplas: [{
      motorista_id: 'r', motorista: 'Rui', profissionais: ['a'], profissional: 'Angela', dias: 2, atendimentos: 3, pets: 4,
      pets_por_dia: 2, intervalo_min: 60, espera_entregar_min: 10, espera_buscar_min: 30, tempo_servico_min: 55, tempo_servico_n: 2,
      tosas: 1, recados: 1, problemas: 1, avisos: 1, faturamento: 250, faturamento_por_dia: 125,
    }],
    multas: [
      { id: 'm1', data_hora: '2026-11-10T12:15:00Z', van_id: 'v1', van: 'Van 1', local: 'Av. Kennedy', descricao: 'Auto 1',
        valor: 130.16, vencimento: '2026-11-25', pago_em: null, situacao: 'vencida', motorista: 'Rui', profissional: 'Angela' },
      { id: 'm2', data_hora: '2026-11-12T11:00:00Z', van_id: 'v2', van: 'Van 2', local: null, descricao: null,
        valor: 88.38, vencimento: '2026-11-20', pago_em: '2026-11-19', situacao: 'paga', motorista: 'ninguém na escala',
        profissional: 'ninguém na escala' },
    ],
  }
}

beforeEach(() => {
  vi.resetAllMocks()
  vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-03T15:00:00Z') })
  d.carregarRelatorios.mockResolvedValue(cheio())
  d.carregarMetricasClientes.mockResolvedValue({
    mes: '2026-12-01',
    atendidos: [{ cliente_id: 'c1', nome: 'Ana', n: 2 }, { cliente_id: 'c2', nome: 'Bia', n: 1 }],
    voltaram: [{ cliente_id: 'c2', nome: 'Bia', voltou: '2026-12-05', anterior: '2026-07-10', dias: 148 }],
    cancelados: [{ cliente_id: 'c4', nome: 'Duda', n: 2, motivos: ['Cliente viajou'] }],
  })
  d.carregarPagamentosContador.mockResolvedValue({
    mes: '2026-12-01', total: 150,
    linhas: [
      { id: 'l1', data: '2026-12-05', origem: 'despesa', fornecedor: 'Posto Bom', cnpj: '12345678000190', descricao: 'Combustível', categoria: 'Combustível',
        forma: 'pix', valor: 100, nf: '123', valor_nf: null, sem_nf: false },
      { id: 'l2', data: '2026-12-10', origem: 'despesa', fornecedor: null, cnpj: null, descricao: 'Contador', categoria: 'Contador',
        forma: 'boleto', valor: 50, nf: null, valor_nf: null, sem_nf: true },
    ],
  })
  d.carregarFeitoNoMes.mockResolvedValue({
    mes: '2026-12-01', de: '2026-12-01', ate: '2026-12-31',
    pessoas: [{
      prestador_id: 'p1', nome: 'Ana Banho', funcao: 'banhista', diarias: 2, previstas: 0, valor_diarias: 300, minutos: 0, valor_horas: 0,
      comissoes: 7, qtd_g: 1, valor_g: 10, extra: 30, vales: 50, total: 347,
      semanas: [{ semana: '2026-11-30', de: '2026-12-01', ate: '2026-12-05', diarias: 2, previstas: 0, valor_diarias: 300, minutos: 0,
        valor_horas: 0, comissoes: 7, qtd_g: 1, valor_g: 10, extra: 30, vales: 50, total: 347, motivo_extra: 'Diária de 30/11' }],
    }],
  })
  d.carregarNotasFiscais.mockResolvedValue({
    mes: '2026-12-01', total: 500, sem_tomador: 230,
    notas: [
      { cliente_id: 'c1', nome: 'Ana', documento: '52998224725', tipo: 'PF', sem_cpf: false, valor: 120 },
      { cliente_id: 'c2', nome: 'Bia Pet Ltda', documento: '11222333000181', tipo: 'PJ', sem_cpf: false, valor: 90 },
      { cliente_id: 'c3', nome: 'Cris', documento: null, tipo: null, sem_cpf: true, valor: 60 },
    ],
  })
})
afterEach(() => { vi.useRealTimers() })

const abrir = (url = '/admin/relatorios') => render(<MemoryRouter initialEntries={[url]}><Relatorios /></MemoryRouter>)

describe('variação e ordenação (T77)', () => {
  it('variação com sinal', () => {
    expect(variacao(235, 300)?.texto).toBe('− 22%')
    expect(variacao(3, 1)).toEqual({ texto: '+ 200%', sinal: 1 })
    expect(variacao(5, 5)).toEqual({ texto: 'igual', sinal: 0 })
    expect(variacao(1004, 1000)?.texto).toBe('+ 0,4%')
    expect(variacao(10, 0)).toBeNull()
    expect(variacao(null, 60)).toBeNull()
  })
  it('ordena por coluna com vazios no fim', () => {
    const l = [prest({ nome: 'B', tempo_servico_min: 50 }), prest({ nome: 'A', tempo_servico_min: null }), prest({ nome: 'C', tempo_servico_min: 40 })]
    expect(ordenarPrestadores(l, 'tempo_servico_min', true).map((p) => p.nome)).toEqual(['C', 'B', 'A'])
    expect(ordenarPrestadores(l, 'tempo_servico_min', false).map((p) => p.nome)).toEqual(['B', 'C', 'A'])
  })
})

describe('tela Relatórios (T77)', () => {
  it('mostra os números do banco com a variação, do mês de hoje', async () => {
    abrir()
    const fat = within(await screen.findByRole('listitem', { name: 'Faturamento' }))
    expect(d.carregarRelatorios).toHaveBeenCalledWith('2026-12-01')
    expect(fat.getByText('R$ 235,00')).toBeInTheDocument()
    expect(fat.getByText('− 22% vs novembro')).toBeInTheDocument()
    expect(within(screen.getByRole('listitem', { name: 'Atendimentos' })).getByText('+ 200% vs novembro')).toBeInTheDocument()
    expect(within(screen.getByRole('listitem', { name: 'Em aberto' })).getByText('R$ 295,00')).toBeInTheDocument()
    expect(screen.getByLabelText('Frequências')).toHaveTextContent('2 · 0 · 0 · 1')
    expect(screen.getByText(/Por van: Van 1 2 · Van 2 1/)).toBeInTheDocument()
    expect(screen.getByText(/Margem da van = faturamento − despesas da van − prestadores\. Resultado = margem/)).toBeInTheDocument()
    const van1 = within(within(screen.getByRole('table', { name: 'Resultado por van' })).getByRole('row', { name: /Van 1/ }))
    expect(van1.getByText('R$ 165,00')).toBeInTheDocument()
    expect(van1.getByText('R$ 80,00')).toBeInTheDocument()
  })

  it('condomínios do mesmo complexo numa linha com o detalhe; planilha com Complexo, Condomínio e Clientes (U52)', async () => {
    abrir()
    const domo = await screen.findByText('Domo · 3')
    expect(within(domo.closest('li')!).getByText('Domo Life · 2')).toBeInTheDocument()
    expect(within(domo.closest('li')!).getByText('Domo Prime · 1')).toBeInTheDocument()
    expect(screen.getByText('Swiss Park · 2').querySelector('ul')).toBeNull()
    const aba = abasClientes(cheio().clientes).find((x) => x.nome === 'Condomínios')!
    expect(aba.colunas).toEqual(['Complexo', 'Condomínio', 'Clientes'])
    expect(aba.linhas).toEqual([['Domo', 'Domo Life', 2], ['Domo', 'Domo Prime', 1], ['', 'Swiss Park', 2]])
  })

  it('clientes: atendidos, voltaram e cancelaram com quantidade e nomes (Thábata 20/12)', async () => {
    abrir()
    expect(await screen.findByText('Ana · 2 atendimentos')).toBeInTheDocument()
    expect(screen.getByText('Atendidos no mês:').parentElement).toHaveTextContent('2')
    expect(screen.getByText('Bia · voltou em 05/12, 148 dias sem vir')).toBeInTheDocument()
    expect(screen.getByText('Duda · 2 vezes')).toBeInTheDocument()
    expect(screen.getByText('Cliente viajou')).toBeInTheDocument()
  })

  it('prestadores: tempo "em N de M", sem motorista (só em Duplas) e ordenação por coluna', async () => {
    const u = userEvent.setup({ advanceTimers: vi.advanceTimersByTime })
    abrir()
    const tabela = within(await screen.findByRole('table', { name: 'Prestadores' }))
    expect(tabela.getByRole('row', { name: /Angela/ })).toHaveTextContent('55 min (em 2 de 3)')
    expect(tabela.queryByRole('row', { name: /Rui/ })).not.toBeInTheDocument()
    await u.click(tabela.getByRole('button', { name: 'Dias' }))
    const nomes = () => tabela.getAllByRole('row').slice(1).map((r) => r.querySelector('th')?.textContent)
    expect(nomes()).toEqual(['Zeca', 'Angela'])
    await u.click(tabela.getByRole('button', { name: /Dias/ }))
    expect(nomes()).toEqual(['Angela', 'Zeca'])
  })

  it('duplas: profissional + motorista, avisos e faturamento por dia', async () => {
    abrir()
    const t = await screen.findByRole('table', { name: 'Duplas' })
    const linha = within(t).getByRole('row', { name: /Angela \+ Rui/ })
    expect(linha).toHaveTextContent('55 min (em 2 de 3)')
    expect(linha).toHaveTextContent('R$ 250,00')
    expect(linha).toHaveTextContent('R$ 125,00')
  })

  it('multas × motorista: data em Brasília, situação e quem estava na escala (U11)', async () => {
    const u = userEvent.setup({ advanceTimers: vi.advanceTimersByTime })
    abrir()
    const t = within(await screen.findByRole('table', { name: 'Multas' }))
    const m1 = t.getByRole('row', { name: /10\/11\/2026 09:15/ })
    expect(m1).toHaveTextContent('Van 1')
    expect(m1).toHaveTextContent('R$ 130,16')
    expect(m1).toHaveTextContent('Vencida')
    expect(m1).toHaveTextContent('Rui')
    expect(m1).toHaveTextContent('Angela')
    const m2 = t.getByRole('row', { name: /12\/11\/2026 08:00/ })
    expect(m2).toHaveTextContent('Paga em 19/11/2026')
    expect(m2).toHaveTextContent('ninguém na escala')
    await u.click(screen.getByRole('button', { name: 'Baixar planilha: Relatório Multas × motorista' }))
    const [arquivo, abas] = vi.mocked(planilha.baixarPlanilha).mock.calls[0]
    expect(arquivo).toBe('Relatório Multas motorista dezembro de 2026.xlsx')
    expect(abas[0].linhas[0]).toEqual(['10/11/2026 09:15', 'Van 1', 'Av. Kennedy', 'Auto 1', { reais: 130.16 }, '25/11/2026',
      'Vencida', '', 'Rui', 'Angela'])
  })

  it('mês sem dado mostra vazio, sem erro', async () => {
    const vazio: dados.Relatorios = {
      geral: { mes: '2027-01-01', atual: num('2027-01-01', {}), anterior: num('2026-12-01', {}) },
      procedimentos: [],
      clientes: { mes: '2027-01-01', referencia: '2027-01-31', novos: [], pararam: [], frequencias: { semanal: 0, quinzenal: 0, mensal: 0, avulso: 0 },
        condominios: [], maiores_faturas: [], esperam_entregar: [], esperam_buscar: [] },
      resultado: { mes: '2027-01-01', fechado: false, vans: [], total: linhaVan('', {}) },
      prestadores: [],
      duplas: [],
      multas: [],
      nf: { mes: '2027-01-01', semanas: [], pessoas: [] },
      fluxo: { mes: '2027-01-01', recebido: 0, receitas_avulsas: 0, despesas: 0, gastos_caixa: 0, prestadores: 0, vales: 0, entradas: 0, saidas: 0, saldo: 0 },
    }
    d.carregarRelatorios.mockResolvedValue(vazio)
    abrir('/admin/relatorios?mes=2027-01')
    expect(await screen.findByText('Nenhum atendimento finalizado no mês.')).toBeInTheDocument()
    expect(d.carregarRelatorios).toHaveBeenCalledWith('2027-01-01')
    expect(screen.getAllByText('Ninguém na escala neste mês.')).toHaveLength(2)
    expect(screen.getByText('Nenhuma multa neste mês.')).toBeInTheDocument()
    expect(screen.getByText('Nenhuma semana paga com sábado neste mês.')).toBeInTheDocument()
    expect(within(screen.getByRole('listitem', { name: 'Em aberto' })).getByText('—')).toBeInTheDocument()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it('"Baixar planilha" em cada bloco baixa o arquivo com o nome do relatório e do mês (T78)', async () => {
    const u = userEvent.setup({ advanceTimers: vi.advanceTimersByTime })
    abrir()
    await screen.findByRole('table', { name: 'Prestadores' })
    // "Pagamentos para o contador" carrega sozinho: esperar por ele (senão a contagem depende de quem chega antes)
    await screen.findByRole('button', { name: 'Baixar planilha: Relatório Pagamentos para o contador' })
    await screen.findByRole('button', { name: 'Baixar planilha: Relatório Notas fiscais do mês' })
    await screen.findByRole('button', { name: 'Baixar planilha: Relatório Receitas de parcerias' })
    await screen.findByRole('button', { name: 'Baixar planilha: Relatório Quanto cada prestador fez' })
    expect(screen.getAllByRole('button', { name: /^Baixar planilha/ })).toHaveLength(13)
    await u.click(screen.getByRole('button', { name: 'Baixar planilha: Relatório Prestadores' }))
    const [arquivo, abas] = vi.mocked(planilha.baixarPlanilha).mock.calls[0]
    expect(arquivo).toBe('Relatório Prestadores dezembro de 2026.xlsx')
    expect(abas[0].linhas[0].slice(0, 5)).toEqual(['Angela', 'banhista', 2, 3, 4])
    await u.click(screen.getByRole('button', { name: 'Baixar planilha: Relatório Números do mês' }))
    const [arq2, abas2] = vi.mocked(planilha.baixarPlanilha).mock.calls[1]
    expect(arq2).toBe('Relatório Números do mês dezembro de 2026.xlsx')
    expect(abas2[0].colunas).toEqual(['Número', 'dezembro', 'novembro', 'Diferença'])
    expect(abas2[0].linhas[0]).toEqual(['Faturamento', { reais: 235 }, { reais: 300 }, { reais: -65 }])
  })

  it('resultado por van com a retirada confirmada: parte da van e o que fica na empresa (Thábata 10/12)', async () => {
    const c = cheio()
    d.carregarRelatorios.mockResolvedValue({
      ...c,
      retirada: {
        mes: c.resultado.mes, fechado: false, retirada_padrao: 50, pro_labore_padrao: 0, resultado: 80, sugerida: 50,
        socios: [], socios_pendentes: 0,
        confirmada: { valor: 50, pro_labore: 0, distribuicao: 50, sugerida: 50, confirmado_em: '2026-12-31T12:00:00Z' },
        capital_pet: 30, capital_acumulado: 30, meses_confirmados: 1,
        vans: [{ van_id: 'v1', nome: 'Van 1', ativa: true, resultado: 80, retirada: 50, sobra: 30 }],
      },
    })
    abrir()
    const t = within(await screen.findByRole('table', { name: 'Resultado por van' }))
    expect(t.getByRole('columnheader', { name: 'Fica na empresa' })).toBeInTheDocument()
    expect(t.getByRole('row', { name: /^Van 1/ })).toHaveTextContent(/R\$\s50,00.*R\$\s30,00$/)
  })

  it('pagamentos para o contador: CNPJ formatado, linha sem NF destacada e planilha (U28)', async () => {
    const u = userEvent.setup({ advanceTimers: vi.advanceTimersByTime })
    abrir()
    const t = within(await screen.findByRole('table', { name: 'Pagamentos para o contador' }))
    expect(t.getByRole('row', { name: /Posto Bom/ })).toHaveTextContent('12.345.678/0001-90')
    expect(t.getByRole('row', { name: /Contador/ })).toHaveTextContent('sem NF')
    expect(screen.getByText('1 pagamento sem NF (destacados em amarelo).')).toBeInTheDocument()
    await u.click(screen.getByRole('button', { name: 'Baixar planilha: Relatório Pagamentos para o contador' }))
    const [arquivo, abas] = vi.mocked(planilha.baixarPlanilha).mock.calls[0]
    expect(arquivo).toBe('Relatório Pagamentos para o contador dezembro de 2026.xlsx')
    expect(abas[0].linhas[1]).toEqual(['10/12/2026', '', '', 'Contador', 'Contador', 'Boleto', { reais: 50 }, '', null, 'SEM NF'])
    expect(abas[0].linhas.at(-1)?.[6]).toEqual({ reais: 150 })
  })

  it('pagamentos para o contador: Incluir NF grava na despesa e recarrega; Editar NF quando já tem (Thábata 20/12)', async () => {
    const u = userEvent.setup({ advanceTimers: vi.advanceTimersByTime })
    vi.mocked(contasPagar.definirNfDespesa).mockResolvedValue()
    abrir()
    const t = within(await screen.findByRole('table', { name: 'Pagamentos para o contador' }))
    expect(t.getByRole('button', { name: 'Editar NF de Combustível' })).toBeInTheDocument()
    await u.click(t.getByRole('button', { name: 'Incluir NF de Contador' }))
    await u.type(t.getByLabelText('Número da NF'), '555')
    await u.click(t.getByRole('button', { name: 'Salvar NF' }))
    expect(contasPagar.definirNfDespesa).toHaveBeenCalledWith('l2', '555')
    expect(d.carregarPagamentosContador).toHaveBeenCalledTimes(2)
  })

  it('notas fiscais do mês: uma por cliente marcado, sem CPF destacado, nota sem tomador, copiar e planilha (U35)', async () => {
    const u = userEvent.setup({ advanceTimers: vi.advanceTimersByTime })
    const escrever = vi.fn().mockResolvedValue(undefined)
    Object.defineProperty(navigator, 'clipboard', { value: { writeText: escrever }, configurable: true })
    abrir()
    const t = within(await screen.findByRole('table', { name: 'Notas fiscais do mês' }))
    expect(t.getByRole('row', { name: /Ana/ })).toHaveTextContent('529.982.247-25')
    expect(t.getByRole('row', { name: /Bia Pet Ltda/ })).toHaveTextContent('11.222.333/0001-81')
    expect(t.getByRole('row', { name: /Cris/ })).toHaveTextContent('sem CPF')
    expect(t.getByRole('row', { name: /Sem tomador/ })).toHaveTextContent('R$ 230,00')
    expect(t.getByRole('row', { name: /Total do mês/ })).toHaveTextContent('R$ 500,00')
    expect(screen.getByText(/1 cliente marcado sem CPF\/CNPJ/)).toBeInTheDocument()
    await u.click(screen.getByRole('button', { name: 'Copiar lista' }))
    expect(escrever.mock.calls[0][0]).toContain('4. Sem tomador: R$')
    await u.click(screen.getByRole('button', { name: 'Baixar planilha: Relatório Notas fiscais do mês' }))
    const [, abas] = vi.mocked(planilha.baixarPlanilha).mock.calls[0]
    expect(abas[0].colunas).toEqual(['Nota', 'Tomador', 'CPF/CNPJ', 'Valor'])
    expect(abas[0].linhas[2]).toEqual(['3', 'Cris', 'sem CPF', { reais: 60 }])
    expect(abas[0].linhas.at(-1)).toEqual(['Total', '', '', { reais: 500 }])
  })

  it('fluxo de caixa do mês com os números do banco e a planilha (R74)', async () => {
    const u = userEvent.setup({ advanceTimers: vi.advanceTimersByTime })
    abrir()
    const t = within(await screen.findByRole('table', { name: 'Fluxo de caixa' }))
    expect(t.getByRole('row', { name: /Recebido dos clientes/ })).toHaveTextContent('R$ 1.000,00')
    expect(t.getByRole('row', { name: /Prestadores pagos/ })).toHaveTextContent('− R$ 600,00')
    expect(t.getByRole('row', { name: /Saldo do mês/ })).toHaveTextContent('R$ 85,00')
    await u.click(screen.getByRole('button', { name: 'Baixar planilha: Relatório Fluxo de caixa' }))
    const [arquivo, abas] = vi.mocked(planilha.baixarPlanilha).mock.calls[0]
    expect(arquivo).toBe('Relatório Fluxo de caixa dezembro de 2026.xlsx')
    expect(abas[0].linhas.at(-1)).toEqual(['Saldo do mês', { reais: 85 }])
  })

  it('NF do mês por prestador: semana + comissões + extra + correções de ganho, sem vales; copiar o texto e baixar a planilha (R87)', async () => {
    const u = userEvent.setup({ advanceTimers: vi.advanceTimersByTime })
    let copiado = ''
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: async (t: string) => { copiado = t } } })
    abrir()
    const t = within(await screen.findByRole('table', { name: 'NF do mês' }))
    const bispo = t.getByRole('row', { name: /José Bispo/ })
    expect(bispo).toHaveTextContent('R$ 3.687,05')
    expect(bispo).toHaveTextContent('R$ 2.550,00')
    expect(bispo).toHaveTextContent('R$ 6.222,05')
    expect(bispo).toHaveTextContent('4 semanas pagas · ajuste − R$ 15,00')
    expect(t.getByRole('row', { name: /Angela Souza/ })).toHaveTextContent('R$ 520,00')

    await u.click(t.getByRole('button', { name: 'Copiar texto de José Bispo' }))
    expect(copiado).toBe('Olá, José! Valor da nota de dezembro: R$ 6.222,05')
    expect(t.getByRole('button', { name: 'Copiar texto de José Bispo' })).toHaveTextContent('Copiado')
    await u.click(t.getByRole('button', { name: 'Copiar texto de Angela Souza' }))
    expect(copiado).toBe('Olá, Angela! Valor da nota de dezembro: R$ 520,00')

    // semana já terminada sem ninguém pago
    expect(screen.getByText(/Ainda sem ninguém pago: semana de 23\/11 a 28\/11\./)).toBeInTheDocument()

    await u.click(screen.getByRole('button', { name: 'Baixar planilha: Relatório NF do mês' }))
    const [arquivo, abas] = vi.mocked(planilha.baixarPlanilha).mock.calls[0]
    expect(arquivo).toBe('Relatório NF do mês dezembro de 2026.xlsx')
    expect(abas[0].linhas[0]).toEqual(['José Bispo', { reais: 3687.05 }, { reais: 2550 }, { reais: 0 }, { reais: 0 }, { reais: -15 }, { reais: 6222.05 }, 4])
  })

  it('erro do banco aparece em português', async () => {
    d.carregarRelatorios.mockRejectedValue(new Error('Sem permissão'))
    abrir()
    expect(await screen.findByRole('alert')).toHaveTextContent('Sem permissão')
  })
})

describe('Quanto cada prestador fez (Thábata 19/12)', () => {
  it('mostra diárias, comissões, G, extra e total; abre semana a semana', async () => {
    render(<MemoryRouter initialEntries={['/admin/relatorios?mes=2026-12']}><Relatorios /></MemoryRouter>)
    const t = await screen.findByRole('table', { name: 'Quanto cada prestador fez' })
    expect(within(t).getAllByText('2 · R$ 300,00').length).toBeGreaterThan(0)
    expect(within(t).getAllByText('R$ 347,00').length).toBeGreaterThan(0)
    await userEvent.setup().click(within(t).getByRole('button', { name: /Ana Banho/ }))
    expect(within(t).getByText('Semana 01/12 a 05/12')).toBeInTheDocument()
    expect(within(t).getByText('Extra: Diária de 30/11')).toBeInTheDocument()
  })
})
