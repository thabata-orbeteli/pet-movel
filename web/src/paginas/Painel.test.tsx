import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { definirTrabalhaFeriado } from '../dados/cadastros'
import * as visoes from '../dados/painelVisoes'
import type { PainelDia, PainelSemana } from '../dados/painelVisoes'
import type { MetaMes } from '../lib/meta'
import Painel from './Painel'

vi.mock('../dados/painelVisoes')
vi.mock('../dados/cadastros')
vi.mock('../componentes/EscalaSemana', () => ({ default: () => <p>grade da escala</p> }))
vi.mock('../dados/planejamento', () => ({ assinarDia: () => () => {} }))
vi.mock('../lib/useHoje', () => ({ useHoje: () => '2026-12-16' }))
const m = vi.mocked(visoes)

const at = (id: string, situacao: string, extra = {}) => ({
  id, data: '2026-12-16', van_id: 'v1', ordem: 1, situacao, cliente: { nome: `Dono ${id}`, bairro: 'Centro', condominio: null },
  itens: [{ id: `i${id}`, pet: { id: `p${id}`, nome: id }, servico: { id: 'b', nome: 'Banho' }, feito: null }], ...extra,
})
const meta = {
  mes: '2026-12-01', meta: 48000, acumulado: { faturado: 41280, projecao: 49800 },
  dias: [{ data: '2026-12-16', faturado: 110, meta: 100, vans: [{ van_id: 'v1', faturado: 110 }] }, { data: '2026-12-09', faturado: 100, meta: 100, vans: [] }],
} as unknown as MetaMes
const dia = (p: Partial<PainelDia> = {}) => ({
  dia: { pendencias: { pedidos: 4, mensais: 1 }, vans: [{ id: 'v1', nome: 'Van 1' }, { id: 'v2', nome: 'Van 2' }], atendimentos: [
    at('Thor', 'finalizado', { hora_iniciado: '2026-12-16T12:00:00Z', hora_finalizado: '2026-12-16T12:40:00Z', hora_entregue: '2026-12-16T12:45:00Z' }), at('Mel', 'agendado', { ordem: 2 })] },
  operacao: null, caixas: { v1: 'aberto' }, meta, ticketMes: 104,
  contas: [{ id: 'c', vencimento: '2026-12-10', valor: 120, descricao: 'Luz' }, { id: 'f', vencimento: '2026-12-20', valor: 9, descricao: 'Futura' }],
  extra: { cobrancas: 0, caixas: [{ van: 'Van 1', data: '2026-12-15' }], pedidos: ['Repor shampoo'] },
  pendencias: {
    hoje: '2026-12-16', dias_passados: [{ data: '2026-12-08', sem_finalizar: 1, sem_preco: 0 }],
    dias_sem_trabalho: [{ data: '2026-12-26', motivo: 'Pós Natal', atendimentos: 5 }],
    avisar_hoje: [{ id: 'x', van: 'Van 2', cliente: 'Maria', motivo: 'portão fechado', hora: '2026-12-16T13:05:00Z' }], pedidos_encaixe: 4,
  },
  avisos: [{ id: 'av', tipo: 'conflito', texto: 'Cliente viajando', data: null, created_at: '' }, { id: 'mu', tipo: 'multa_vence', texto: 'Multa vence amanhã', data: null, created_at: '' }],
  erros: ['Sem permissão'], ...p,
}) as unknown as PainelDia
const abrir = (rota = '/admin/painel') => render(<MemoryRouter initialEntries={[rota]}><Painel /></MemoryRouter>)

describe('Painel em 3 visões (U117)', () => {
  beforeEach(() => { m.carregarPainelDia.mockResolvedValue(dia()) })

  it('abre em Dia: linha do tempo por cliente; parte que falhou não derruba o resto', async () => {
    abrir()
    const vivo = await screen.findByRole('region', { name: 'Ao vivo' })
    expect(screen.getByRole('tab', { name: /^Dia/ })).toHaveAttribute('aria-selected', 'true')
    expect(within(vivo).getByText(/1 de 2 pets atendidos/)).toBeInTheDocument()
    expect(within(vivo).getByRole('heading', { name: 'Van 1 · 1 de 2 pets entregues' })).toBeInTheDocument()
    expect(within(vivo).getAllByRole('listitem').map((l) => l.textContent)).toEqual([expect.stringMatching(/^Centro · Dono Thor ✓entregue 9h45$/), expect.stringMatching(/^Centro · Dono Melfalta /)])
    expect(within(vivo).queryByText(/Van 2/)).not.toBeInTheDocument()
    expect(screen.getByRole('alert')).toHaveTextContent('Parte do painel não carregou: Sem permissão')
  })
  it('Para fazer hoje: uma linha por assunto com o link da ação', async () => {
    abrir()
    const q = within(await screen.findByRole('region', { name: 'Para fazer hoje' }))
    expect(q.getByText('Van 2, Maria: portão fechado')).toBeInTheDocument()
    expect(within(q.getByRole('list', { name: 'Vencidas' })).getByRole('listitem')).toHaveTextContent(/^Luz · 10\/12R\$\s120,00$/)
    expect(q.queryByText(/Futura/)).not.toBeInTheDocument()
    expect(q.getByRole('link', { name: 'Pagar' })).toHaveAttribute('href', '/admin/despesas?aba=a-pagar&marcar=c')
    expect(q.getByRole('link', { name: 'Finalizar' })).toHaveAttribute('href', '/admin?dia=2026-12-08')
    expect(q.getByRole('link', { name: 'Mudar de dia' })).toHaveAttribute('href', '/admin?dia=2026-12-26')
    // separados, nunca somados (Thábata 23/12)
    expect(q.getByText('Pendências').closest('li')).toHaveTextContent(/^4Pendências/)
    expect(q.getByText('Mensais sem dia fixo').closest('li')).toHaveTextContent(/^1Mensais/)
    expect(q.getAllByRole('link', { name: 'Encaixar' }).map((l) => l.getAttribute('href'))).toEqual(['/admin/encaixar', '/admin/encaixar'])
    expect(q.getByRole('link', { name: 'Conferir' })).toHaveAttribute('href', '/admin/caixas')
    expect(q.getByText('Repor shampoo')).toBeInTheDocument()
    expect(q.getByText('Aviso da agenda')).toBeInTheDocument()
    expect(q.getByText('Cadastros')).toBeInTheDocument()
  })
  it('contas para pagar hoje: junta as dos dias parados que vêm logo depois (Tata 23/12)', async () => {
    const c = (id: string, vencimento: string) => ({ id, vencimento, valor: 100, descricao: id })
    m.carregarPainelDia.mockResolvedValue(dia({
      contas: [c('hoje', '2026-12-16'), c('folga', '2026-12-17'), c('futura', '2026-12-18')] as PainelDia['contas'], antecipar: [{ data: '2026-12-17', motivo: 'Aniversário' }],
    }))
    abrir()
    const q = within(await screen.findByRole('region', { name: 'Contas para pagar hoje' }))
    expect(q.getByText(/200,00/)).toBeInTheDocument()
    expect(q.getByRole('list', { name: 'Vencem quinta, 17/12 · Aniversário' })).toHaveTextContent('folga')
    expect(q.queryByText('futura')).not.toBeInTheDocument()
    expect(q.getByRole('link', { name: 'Pagar' })).toHaveAttribute('href', '/admin/despesas?aba=a-pagar&marcar=hoje,folga')
  })
  it('feriado chegando: pergunta se vai trabalhar e recarrega (Thábata 23/12)', async () => {
    m.carregarPainelDia.mockResolvedValue(dia({ feriados: [{ data: '2026-12-25', nome: 'Natal', clientes: 6 }] }))
    abrir()
    expect(await screen.findByText('feriado · 6 clientes marcados')).toBeInTheDocument()
    const q = within(await screen.findByRole('group', { name: 'Vai trabalhar? Natal, 25/12' }))
    m.carregarPainelDia.mockResolvedValue(dia({ feriados: [] }))
    await userEvent.click(q.getByRole('button', { name: 'Não' }))
    expect(definirTrabalhaFeriado).toHaveBeenCalledWith('2026-12-25', false)
    await waitFor(() => expect(screen.queryByRole('group', { name: /Natal/ })).not.toBeInTheDocument())
  })
  it('nada para fazer: "Tudo em dia hoje ✓"', async () => {
    m.carregarPainelDia.mockResolvedValue(dia({ contas: [], avisos: [], pendencias: null, extra: null, erros: [], dia: { ...dia().dia!, pendencias: { pedidos: 0, mensais: 0 } } }))
    abrir()
    expect(await screen.findByText('Tudo em dia hoje ✓')).toBeInTheDocument()
  })
  it('dinheiro do dia no Ao vivo: "não atingiu" só depois que as vans fecham o caixa', async () => {
    const baixa = { ...meta, dias: [{ data: '2026-12-16', faturado: 60, meta: 100, vans: [{ van_id: 'v1', faturado: 60 }] }] } as unknown as MetaMes
    m.carregarPainelDia.mockResolvedValue(dia({ meta: baixa }))
    const { unmount } = abrir()
    const r = await screen.findByRole('region', { name: 'Ao vivo' })
    expect(within(r).getByText(/^Faltam/)).toHaveTextContent('40,00')
    expect(within(r).getByText('caixa aberto')).toBeInTheDocument()
    expect(within(r).queryByText(/✗/)).not.toBeInTheDocument()
    unmount()
    m.carregarPainelDia.mockResolvedValue(dia({ meta: baixa, caixas: { v1: 'fechado' } }))
    const { unmount: fechar } = abrir()
    expect(await screen.findByText('✗ Não atingiu a meta')).toBeInTheDocument()
    expect(screen.getByText('caixa fechado')).toBeInTheDocument()
    fechar()
    // sem caixa no dia não é "aberto" (U125)
    m.carregarPainelDia.mockResolvedValue(dia({ meta: baixa, caixas: {} }))
    abrir()
    expect(await screen.findByText('caixa não aberto')).toBeInTheDocument()
    expect(screen.queryByText('caixa aberto')).not.toBeInTheDocument()
  })
  it('Semana: vagas, encaixes e faturado; troca pela aba', async () => {
    m.carregarPainelSemana.mockResolvedValue({
      vagas: { vans: [{ id: 'v1', nome: 'Van 1', limite_pets: null }], limite: 10, pesos: new Map(), escala: [], diasTrabalho: null,
        feriados: [{ data: '2026-12-18', nome: 'Folga', abrangencia: 'empresa', meio_expediente: false }, { data: '2026-12-17', nome: 'Aniversário do estado', abrangencia: 'estadual', meio_expediente: false }],
        atendimentos: [{ data: '2026-12-16', van_id: 'v1', situacao: 'finalizado', motivo_cancelamento: null, itens: [{ pet_id: 'p', servico_id: 'b', feito: true, servico: { nome: 'Banho' } }] }] },
      encaixar: { pedidos: 4, mensais: 1, voltam: 0 }, metas: [meta], erros: [],
    } as PainelSemana)
    abrir()
    await userEvent.click(screen.getByRole('tab', { name: /^Semana/ }))
    const vagas = within(await screen.findByRole('region', { name: 'Vagas da semana' }))
    expect(vagas.getByText('1/10')).toBeInTheDocument()
    expect(vagas.getByText('folga')).toBeInTheDocument()
    expect(vagas.getByText('feriado')).toHaveAttribute('title', 'Aniversário do estado')
    expect(within(screen.getByRole('region', { name: 'Para encaixar' })).getAllByRole('listitem').map((l) => l.textContent)).toEqual(['4Pendências', '1Mensais sem dia fixosem banho marcado neste mês'])
    expect(screen.queryByText(/volta de viagem/)).not.toBeInTheDocument()
    expect(within(screen.getByRole('region', { name: 'Faturado na semana' })).getByText('▲ 10%')).toBeInTheDocument()
    expect(m.carregarPainelSemana).toHaveBeenCalledWith('2026-12-14', '2026-12-16', true)
  })
  it('Mês: meta, saldo, comparação até o mesmo dia e clientes', async () => {
    m.carregarPainelMes.mockResolvedValue({ meta, retirada: 1200, erros: [], mes: {
      mes: '2026-12-01', dia: 16, entradas: 9000, entradas_anterior: 8000, saidas: 4300, saidas_anterior: null, meses_media: 1,
      acima_da_media: [{ categoria: 'Vans › Combustível', valor: 118, media: 100 }],
      clientes: { atendidos: 212, novos: null, media: 205, meses_media: 1 }, a_receber: { total: 6380, atrasados: 7 },
    } })
    abrir('/admin/painel?visao=mes')
    const dez = within(await screen.findByRole('region', { name: 'Dezembro' }))
    expect(dez.getByText(/86%/)).toBeInTheDocument()
    expect(dez.getByText(/bate a meta ✓/)).toBeInTheDocument()
    // despesa e sócio separados, os dois descontam do saldo (Tata 31/12)
    expect(dez.getByText('Despesas').nextSibling).toHaveTextContent('4.300,00')
    expect(dez.getByText('Sócios').nextSibling).toHaveTextContent('1.200,00')
    expect(dez.getByText('Saldo do mês').nextSibling).toHaveTextContent('3.500,00')
    expect(dez.getByText('7 atrasados')).toBeInTheDocument()
    expect(dez.queryByRole('link', { name: 'Cobrar' })).not.toBeInTheDocument() // tirado (Thábata 23/12)
    const entradas = within(screen.getByRole('region', { name: 'Entradas' }))
    expect(entradas.getByText('Dezembro x novembro · até o dia 16')).toBeInTheDocument()
    expect(entradas.getByText('▲ 13%')).toBeInTheDocument()
    const saidas = within(screen.getByRole('region', { name: 'Saídas' }))
    expect(saidas.getByText('sem lançamentos em novembro')).toBeInTheDocument()
    expect(saidas.getByText('Combustível +18%')).toBeInTheDocument()
    expect(within(screen.getByRole('region', { name: 'Clientes' })).getByText('Novos').nextSibling).toHaveTextContent('—')
    expect(screen.getByRole('link', { name: 'Resultado por van' })).toHaveAttribute('href', '/admin/relatorios?mes=2026-12&aba=resultados')
  })
})
