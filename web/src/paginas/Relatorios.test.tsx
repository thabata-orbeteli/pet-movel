import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import * as dados from '../dados/relatorios'
import * as indicadores from '../dados/indicadores'
import * as painel from '../dados/painel'
import type { PrevisaoIndicadores } from '../lib/indicadores'
import * as planilha from '../lib/planilha'
import { abasClientes, ordenarDuplas, ordenarPrestadores, variacao } from '../lib/relatorios'
import Relatorios from './Relatorios'

vi.mock('../dados/relatorios')
vi.mock('../dados/indicadores')
vi.mock('../dados/painel')
vi.mock('../componentes/GiroEmpresa', () => ({ default: () => <p>giro</p> }))
vi.mock('../componentes/FornecedoresMaisGasto', () => ({ default: () => <p>fornecedores</p> }))
vi.mock('../componentes/RelatorioFaturamento', () => ({ default: () => <p>faturamento por cliente</p> }))
vi.mock('../componentes/RelatorioCliente', () => ({ default: () => <p>atendimentos por cliente</p> }))
vi.mock('../dados/parcerias', () => ({
  listarParceiros: async () => [], carregarReceitasParcerias: async () => [],
}))
vi.mock('../lib/planilha', async (orig) => ({ ...(await orig<typeof planilha>()), baixarPlanilha: vi.fn() }))
const d = vi.mocked(dados)

const num = (mes: string, p: Partial<dados.NumerosMes>): dados.NumerosMes => ({
  mes, faturamento: 0, visitas: 0, atendimentos: 0, pets_atendidos: 0, servicos: 0, clientes_ativos: 0, media_por_cliente: null, em_aberto: null, ...p,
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
      atual: num(mes, { faturamento: 235, visitas: 2, atendimentos: 3, pets_atendidos: 3, servicos: 4, clientes_ativos: 3, media_por_cliente: 78.33, em_aberto: 295 }),
      anterior: num('2026-11-01', { faturamento: 300, visitas: 2, atendimentos: 1, pets_atendidos: 1, servicos: 2, clientes_ativos: 1, media_por_cliente: 60, em_aberto: 60 }),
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
  d.carregarResultado.mockResolvedValue({ ...cheio().resultado, vans: [{ ...cheio().resultado.vans[0], faturamento: 100 }],
    total: { ...linhaVan('', { faturamento: 100, resultado: 40, rateio: 60 }) } })
  vi.mocked(painel.carregarPainelBanco).mockResolvedValue({
    mes: '2026-12-01', hoje: { data: '2026-12-03', agendados: 0, em_andamento: 0, finalizados: 0, cancelados: 0, vans: [] },
    regioes: [{ bairro: 'Jardim', atendimentos: 4, pets: 6 }], semana: [{ dia_semana: 1, atendimentos: 2, pets: 5 }],
  })
  vi.mocked(indicadores.carregarIndicadores).mockResolvedValue({
    mes: '2026-12-01', dia_semana: [{ dia_semana: 1, nome: 'Segunda', dias: 2, faturamento: 200, media: 100 }],
  } as unknown as PrevisaoIndicadores)
  d.carregarMetricasClientes.mockResolvedValue({
    mes: '2026-12-01',
    atendidos: [{ cliente_id: 'c1', nome: 'Ana', n: 2 }, { cliente_id: 'c2', nome: 'Bia', n: 1 }],
    voltaram: [{ cliente_id: 'c2', nome: 'Bia', voltou: '2026-12-05', anterior: '2026-07-10', dias: 148 }],
    cancelados: [{ cliente_id: 'c4', nome: 'Duda', n: 2, motivos: ['Cliente viajou'] }],
  })
  d.carregarRitmoClientes.mockResolvedValue({ mes: '2026-12-01', atual: true, pronto_em: '2027-02-01', menos: [], mais: [] })
  d.carregarFormaPrestadores.mockResolvedValue([
    { prestador_id: 'p1', nome: 'Ana Banho', dinheiro: 200, pix: 0, falta_dizer: 47, vale_caixa: 50, vale_carlos: 0 },
    { prestador_id: 'p2', nome: 'Beto', dinheiro: 0, pix: 500, falta_dizer: 0, vale_caixa: 0, vale_carlos: 0 }])
  d.carregarFeitoNoMes.mockResolvedValue({
    mes: '2026-12-01', de: '2026-12-01', ate: '2026-12-31',
    pessoas: [{
      prestador_id: 'p1', nome: 'Ana Banho', funcao: 'banhista', diarias: 2, previstas: 0, valor_diarias: 300, minutos: 0, valor_horas: 0,
      comissoes: 7, qtd_g: 1, valor_g: 10, extra: 30, vales: 50, total: 347,
      semanas: [{ semana: '2026-11-30', de: '2026-12-01', ate: '2026-12-05', diarias: 2, previstas: 0, valor_diarias: 300, minutos: 0,
        valor_horas: 0, comissoes: 7, qtd_g: 1, valor_g: 10, extra: 30, vales: 50, total: 347, motivo_extra: 'Diária de 30/11' }],
    }],
  })
})
afterEach(() => { vi.useRealTimers() })

const RES = '/admin/relatorios?aba=resultados'
const CLI = '/admin/relatorios?aba=clientes'
const EQ = '/admin/relatorios?aba=equipe'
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
    abrir('/admin/relatorios?aba=atendimentos')
    const fat = within(await screen.findByRole('listitem', { name: 'Faturamento' }))
    expect(d.carregarRelatorios).toHaveBeenCalledWith('2026-12-01')
    expect(fat.getByText('R$ 235,00')).toBeInTheDocument()
    expect(fat.getByText('− 22% vs novembro')).toBeInTheDocument()
    expect(screen.queryByRole('listitem', { name: 'Atendimentos' })).not.toBeInTheDocument()
    expect(within(screen.getByRole('listitem', { name: 'Pets atendidos' })).getByText('+ 200% vs novembro')).toBeInTheDocument()
    const serv = within(screen.getByRole('listitem', { name: 'Total de serviços' }))
    expect(serv.getByText('4')).toBeInTheDocument()
    expect(serv.getByText('+ 100% vs novembro')).toBeInTheDocument()
    expect(within(screen.getByRole('listitem', { name: 'Em aberto' })).getByText('R$ 295,00')).toBeInTheDocument()
    expect(screen.getByText(/Por van: Van 1 2 · Van 2 1/)).toBeInTheDocument()
    const seg = within(await screen.findByRole('table', { name: 'Dias da semana' })).getByRole('row', { name: /Segunda/ })
    expect(seg).toHaveTextContent(/Segunda52R\$\s200,00R\$\s100,00/)
    expect(screen.queryByRole('table', { name: 'Resultado do mês' })).not.toBeInTheDocument()
  })

  it('6 abas; resultado do mês: entrou, saiu por grupo e sobrou, no total e por van (U86)', async () => {
    const u = userEvent.setup({ advanceTimers: vi.advanceTimersByTime })
    abrir()
    expect(screen.getAllByRole('tab').map((t) => t.textContent)).toEqual(['Resultado', 'Dinheiro', 'Atendimentos', 'Clientes', 'Equipe', 'Metas'])
    expect(screen.getByRole('tab', { name: 'Resultado' })).toHaveAttribute('aria-selected', 'true')
    await u.click(screen.getByRole('tab', { name: 'Resultado' }))
    const t = within(await screen.findByRole('table', { name: 'Resultado do mês' }))
    expect(t.getByRole('row', { name: /^Entrou/ })).toHaveTextContent(/R\$\s165,00R\$\s165,00/)
    expect(t.getByRole('row', { name: /^Rateio/ })).toHaveTextContent('R$ 20,00')
    expect(t.getByRole('row', { name: /^Sobrou/ })).toHaveTextContent('R$ 80,00')
    expect(screen.queryByRole('row', { name: /^Margem da van/ })).not.toBeInTheDocument()
    expect(await within(screen.getByRole('listitem', { name: 'Sobrou' })).findByText('+ 100% vs novembro')).toBeInTheDocument()
    expect(d.carregarResultado).toHaveBeenCalledWith('2026-11-01')
    expect(screen.queryByText(/Notas fiscais do mês|para o contador|NF do mês/)).not.toBeInTheDocument()
  })

  it('endereços antigos continuam abrindo (?aba=cliente, previsao)', async () => {
    abrir('/admin/relatorios?aba=cliente')
    expect(screen.getByRole('tab', { name: 'Clientes' })).toHaveAttribute('aria-selected', 'true')
    expect(screen.getByText('atendimentos por cliente')).toBeInTheDocument()
    expect(await screen.findByRole('row', { name: /Jardim/ })).toHaveTextContent('Jardim46')
  })
  it('as setas andam um mês', async () => {
    const u = userEvent.setup({ advanceTimers: vi.advanceTimersByTime })
    abrir()
    await u.click(screen.getByRole('button', { name: 'Mês anterior' }))
    expect(d.carregarRelatorios).toHaveBeenLastCalledWith('2026-11-01')
  })

  it('clientes: só os cinco itens; sem condomínios, maiores faturas e cancelados, também na planilha (Tata 20/12)', async () => {
    abrir(CLI)
    const novos = await screen.findByText(/· 2 atendimentos/)
    // "Atendimentos por cliente" é o primeiro cartão (Thábata 23/12)
    expect(screen.getByText('atendimentos por cliente').compareDocumentPosition(novos) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(screen.queryByText(/Condomínios com mais clientes/)).not.toBeInTheDocument()
    expect(screen.queryByText(/Maiores faturas do mês/)).not.toBeInTheDocument()
    expect(screen.queryByText(/Cancelaram ou faltaram/)).not.toBeInTheDocument()
    expect(abasClientes(cheio().clientes).map((x) => x.nome)).toEqual(['Novos', 'Pararam', 'Frequências'])
  })

  it('clientes: atendidos e reativados com quantidade e nomes (Thábata 20/12)', async () => {
    abrir(CLI)
    expect((await screen.findByText(/· 2 atendimentos/)).closest('li')).toHaveTextContent('Ana · 2 atendimentos')
    expect(screen.getAllByRole('link', { name: 'Ana' })[0].getAttribute('href')).toContain('/admin/clientes/c1')
    expect(screen.getByLabelText('Frequências')).toHaveTextContent('Semanal · quinzenal · avulso: 2 · 0 · 1')
    expect(screen.getByText('Atendidos no mês:').parentElement).toHaveTextContent('2')
    expect(screen.getByText(/Reativados/).parentElement).toHaveTextContent('1')
    expect(screen.getByText(/voltou em 05\/12, 148 dias sem vir/)).toHaveTextContent('Bia')
  })

  it('clientes: vindo menos e mais que o costume; sem histórico, diz quando começa (Thábata 23/12)', async () => {
    const { unmount } = abrir(CLI)
    expect(await screen.findByText(/aparece a partir de fevereiro/i)).toBeInTheDocument()
    unmount()
    d.carregarRitmoClientes.mockResolvedValue({
      mes: '2026-12-01', atual: true, pronto_em: '2026-11-01',
      menos: [{ cliente_id: 'c1', nome: 'Ana', n: 2, media: 4.3 }, { cliente_id: 'c4', nome: 'Duda', n: 0, media: 1 }],
      mais: [{ cliente_id: 'c2', nome: 'Bia', n: 3, media: 1 }],
    })
    abrir(CLI)
    expect((await screen.findByText(/2 vezes, costuma vir 4,3/)).closest('li')).toHaveTextContent('Ana')
    expect(screen.getByText(/nenhuma vez, costuma vir 1/)).toHaveTextContent('Duda')
    expect(screen.getByText('Vindo mais que o costume:').parentElement).toHaveTextContent('1')
    expect(screen.getByText(/já conta o que está marcado/)).toBeInTheDocument()
  })

  it('prestadores: tempo "em N de M", sem motorista (só em Duplas) e ordenação por coluna', async () => {
    const u = userEvent.setup({ advanceTimers: vi.advanceTimersByTime })
    abrir(EQ)
    const tabela = within(await screen.findByRole('table', { name: 'O que cada um fez' }))
    expect(tabela.getByRole('row', { name: /Angela/ })).toHaveTextContent('55 min (em 2 de 3)')
    expect(tabela.queryByRole('row', { name: /Rui/ })).not.toBeInTheDocument()
    await u.click(tabela.getByRole('button', { name: 'Dias' }))
    const nomes = () => tabela.getAllByRole('row').slice(1).map((r) => r.querySelector('th')?.textContent)
    expect(nomes()).toEqual(['Zeca', 'Angela'])
    await u.click(tabela.getByRole('button', { name: /Dias/ }))
    expect(nomes()).toEqual(['Angela', 'Zeca'])
  })

  it('duplas: profissional + motorista, avisos e faturamento por dia', async () => {
    abrir(EQ)
    const t = await screen.findByRole('table', { name: 'Duplas' })
    const linha = within(t).getByRole('row', { name: /Angela \+ Rui/ })
    expect(linha).toHaveTextContent('55 min (em 2 de 3)')
    expect(linha).toHaveTextContent('R$ 250,00')
    expect(linha).toHaveTextContent('R$ 125,00')
  })

  it('duplas: ordena por qualquer coluna; número como número, texto como texto e vazio no fim (Tata 30/12)', async () => {
    const u = userEvent.setup({ advanceTimers: vi.advanceTimersByTime })
    const base = cheio()
    const dupla = (profissional: string, p: Partial<dados.LinhaDupla>) => ({ ...base.duplas[0], profissionais: [profissional], profissional, ...p })
    const duplas = [
      dupla('Érica', { pets: 9, pets_por_dia: 4.5, tempo_servico_min: null, faturamento: 900 }),
      dupla('Zeca', { pets: 100, pets_por_dia: 8, tempo_servico_min: 20, faturamento: 1000 }),
      dupla('Fabi', { pets: 20, pets_por_dia: 10, tempo_servico_min: 30, faturamento: 80 }),
    ]
    d.carregarRelatorios.mockResolvedValue({ ...base, duplas })
    abrir(EQ)
    const t = within(await screen.findByRole('table', { name: 'Duplas' }))
    const nomes = () => t.getAllByRole('row').slice(1).map((r) => r.querySelector('th')?.textContent?.split(' +')[0])
    const tocar = (nome: string) => u.click(t.getByRole('button', { name: nome }))
    expect(nomes()).toEqual(['Fabi', 'Zeca', 'Érica'])
    expect(t.getByRole('columnheader', { name: 'Pets por dia' })).toHaveAttribute('aria-sort', 'descending')
    await tocar('Pets')
    expect(nomes()).toEqual(['Zeca', 'Fabi', 'Érica'])
    await tocar('Pets')
    expect(nomes()).toEqual(['Érica', 'Fabi', 'Zeca'])
    expect(t.getByRole('columnheader', { name: 'Pets' })).toHaveAttribute('aria-sort', 'ascending')
    await tocar('Faturamento')
    expect(nomes()).toEqual(['Zeca', 'Érica', 'Fabi'])
    await tocar('Dupla')
    expect(nomes()).toEqual(['Érica', 'Fabi', 'Zeca'])
    const tempo = (crescente: boolean) => ordenarDuplas(duplas, 'tempo_servico_min', crescente).map((x) => x.profissional)
    expect(tempo(true)).toEqual(['Zeca', 'Fabi', 'Érica'])
    expect(tempo(false)).toEqual(['Fabi', 'Zeca', 'Érica'])
  })

  it('multas: data em Brasília, situação e quem estava na escala (U11)', async () => {
    const u = userEvent.setup({ advanceTimers: vi.advanceTimersByTime })
    abrir(EQ)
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
    await u.click(screen.getByRole('button', { name: 'Baixar planilha: Relatório Multas' }))
    const [arquivo, abas] = vi.mocked(planilha.baixarPlanilha).mock.calls[0]
    expect(arquivo).toBe('Relatório Multas dezembro de 2026.xlsx')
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
      fluxo: { mes: '2027-01-01', recebido: 0, receitas_avulsas: 0, despesas: 0, gastos_caixa: 0, prestadores: 0, vales: 0, entradas: 0, saidas: 0, saldo: 0 },
    }
    d.carregarRelatorios.mockResolvedValue(vazio)
    const { unmount } = abrir('/admin/relatorios?mes=2027-01&aba=atendimentos')
    expect(await screen.findByText('Nenhum atendimento finalizado no mês.')).toBeInTheDocument()
    expect(d.carregarRelatorios).toHaveBeenCalledWith('2027-01-01')
    expect(within(screen.getByRole('listitem', { name: 'Em aberto' })).getByText('—')).toBeInTheDocument()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    unmount()
    abrir('/admin/relatorios?mes=2027-01&aba=equipe')
    await screen.findByText('Nenhuma multa neste mês.')
    expect(screen.getAllByText('Ninguém na escala neste mês.')).toHaveLength(2)
    expect(screen.getByText('Nenhuma multa neste mês.')).toBeInTheDocument()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it('"Baixar planilha" em cada bloco baixa o arquivo com o nome do relatório e do mês (T78)', async () => {
    const u = userEvent.setup({ advanceTimers: vi.advanceTimersByTime })
    abrir('/admin/relatorios?aba=atendimentos')
    await screen.findByRole('button', { name: 'Baixar planilha: Relatório Dias da semana' })
    expect(screen.getAllByRole('button', { name: /^Baixar planilha/ })).toHaveLength(3)
    await u.click(screen.getByRole('button', { name: 'Baixar planilha: Relatório Números do mês' }))
    const [arq, abas] = vi.mocked(planilha.baixarPlanilha).mock.calls[0]
    expect(arq).toBe('Relatório Números do mês dezembro de 2026.xlsx')
    expect(abas[0].colunas).toEqual(['Número', 'dezembro', 'novembro', 'Diferença'])
    expect(abas[0].linhas.map((l) => l[0])).toEqual(['Faturamento', 'Visitas', 'Pets atendidos', 'Total de serviços', 'Clientes ativos', 'Média por cliente', 'Em aberto'])
    expect(abas[0].linhas[0]).toEqual(['Faturamento', { reais: 235 }, { reais: 300 }, { reais: -65 }])
    await u.click(screen.getByRole('tab', { name: 'Resultado' }))
    await screen.findByRole('button', { name: 'Baixar planilha: Relatório Resultado do mês' })
    await u.click(screen.getByRole('button', { name: 'Baixar planilha: Relatório Resultado do mês' }))
    expect(vi.mocked(planilha.baixarPlanilha).mock.calls[1][1][0].linhas).toContainEqual(['Entrou', { reais: 165 }, { reais: 165 }])
    await u.click(screen.getByRole('tab', { name: 'Equipe' }))
    await u.click(await screen.findByRole('button', { name: 'Baixar planilha: Relatório Quanto cada prestador fez e custou' }))
    expect(screen.getAllByRole('button', { name: /^Baixar planilha/ })).toHaveLength(3)
    const equipe = vi.mocked(planilha.baixarPlanilha).mock.calls[2][1]
    expect(equipe.map((a) => a.nome)).toEqual(['O que cada um fez', 'Por prestador', 'Por semana', 'Como foi pago'])
    expect(equipe[0].linhas[0].slice(0, 5)).toEqual(['Angela', 'banhista', 2, 3, 4])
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
    abrir(RES)
    const t = within(await screen.findByRole('table', { name: 'Resultado do mês' }))
    expect(t.getByRole('row', { name: /^Retirada do sócio/ })).toHaveTextContent(/R\$\s50,00R\$\s50,00$/)
    expect(t.getByRole('row', { name: /^Fica na empresa/ })).toHaveTextContent(/R\$\s30,00R\$\s30,00$/)
  })

  it('fluxo de caixa do mês com os números do banco e a planilha (R74)', async () => {
    const u = userEvent.setup({ advanceTimers: vi.advanceTimersByTime })
    abrir('/admin/relatorios?aba=dinheiro')
    const t = within(await screen.findByRole('table', { name: 'Entradas e saídas' }))
    expect(t.getByRole('row', { name: /Recebido dos clientes/ })).toHaveTextContent('R$ 1.000,00')
    expect(t.getByRole('row', { name: /Prestadores pagos/ })).toHaveTextContent('− R$ 600,00')
    expect(t.getByRole('row', { name: /Saldo do mês/ })).toHaveTextContent('R$ 85,00')
    await u.click(screen.getByRole('button', { name: 'Baixar planilha: Relatório Entradas e saídas' }))
    const [arquivo, abas] = vi.mocked(planilha.baixarPlanilha).mock.calls[0]
    expect(arquivo).toBe('Relatório Entradas e saídas dezembro de 2026.xlsx')
    expect(abas[0].linhas.at(-1)).toEqual(['Saldo do mês', { reais: 85 }])
  })

  it('Dinheiro junta entradas e saídas, para onde foi, parcerias e giro; endereços antigos continuam abrindo (Tata 31/12)', async () => {
    const parte = (nome: string) => screen.getByRole('button', { name: nome })
    const { unmount } = render(<MemoryRouter initialEntries={['/admin/relatorios?mes=2026-12&aba=saidas']}><Relatorios /></MemoryRouter>)
    expect(await screen.findByRole('tab', { name: 'Dinheiro' })).toHaveAttribute('aria-selected', 'true')
    expect(within(screen.getByRole('group', { name: 'O que ver em Dinheiro' })).getAllByRole('button').map((b) => b.textContent))
      .toEqual(['Entradas e saídas', 'Para onde foi', 'Parcerias', 'Giro'])
    expect(parte('Para onde foi')).toHaveAttribute('aria-pressed', 'true')
    unmount()
    const giro = render(<MemoryRouter initialEntries={['/admin/relatorios?aba=metas&ver=giro']}><Relatorios /></MemoryRouter>)
    expect(parte('Giro')).toHaveAttribute('aria-pressed', 'true')
    giro.unmount()
    render(<MemoryRouter initialEntries={['/admin/relatorios?aba=metas&ver=historico']}><Relatorios /></MemoryRouter>)
    expect(screen.getByRole('tab', { name: 'Resultado' })).toHaveAttribute('aria-selected', 'true')
    expect(parte('Indicadores e histórico')).toHaveAttribute('aria-pressed', 'true')
  })

  it('erro do banco aparece em português', async () => {
    d.carregarRelatorios.mockRejectedValue(new Error('Sem permissão'))
    abrir()
    expect(await screen.findByRole('alert')).toHaveTextContent('Sem permissão')
  })
})

describe('Quanto cada prestador fez (Thábata 19/12)', () => {
  it('mostra diárias, comissões, G, extra e total; abre semana a semana', async () => {
    render(<MemoryRouter initialEntries={['/admin/relatorios?mes=2026-12&aba=equipe']}><Relatorios /></MemoryRouter>)
    const t = await screen.findByRole('table', { name: 'Quanto cada um custou' })
    expect(within(t).getAllByText('2 · R$ 300,00').length).toBeGreaterThan(0)
    expect(within(t).getAllByText('R$ 347,00').length).toBeGreaterThan(0)
    await userEvent.setup().click(within(t).getByRole('button', { name: /Ana Banho/ }))
    expect(within(t).getByText('Semana 01/12 a 05/12')).toBeInTheDocument()
    expect(within(t).getByText('Extra: Diária de 30/11')).toBeInTheDocument()
  })

  it('mostra quem foi pago em dinheiro e quem foi por Pix (Tata 30/12)', async () => {
    render(<MemoryRouter initialEntries={['/admin/relatorios?mes=2026-12&aba=equipe']}><Relatorios /></MemoryRouter>)
    const t = await screen.findByRole('table', { name: 'Como cada um foi pago' })
    expect(within(t).getByRole('row', { name: /^Ana Banho/ })).toHaveTextContent('Ana BanhoR$ 200,00—R$ 50,00—R$ 47,00R$ 297,00')
    expect(within(t).getByRole('row', { name: /^Total/ })).toHaveTextContent('R$ 797,00')
    expect(screen.getByRole('link', { name: 'Sócios › Prestadores sem NF' })).toHaveAttribute('href', '/admin/retirada?mes=2026-12')
  })
})
