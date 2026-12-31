import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import * as dados from '../dados/fechamento'
import type { FaturaBanco } from '../lib/fechamento'
import CobrarClientes from './CobrarClientes'

vi.mock('../dados/fechamento')
vi.mock('../dados/giro', () => ({ carregarGiro: () => new Promise(() => {}), definirSaldoConta: vi.fn() }))
vi.mock('../lib/van', async (o) => ({ ...(await o<typeof import('../lib/van')>()), hojeSP: () => '2026-12-03' }))
const d = vi.mocked(dados)

const fat = (x: Partial<FaturaBanco> & { id: string; nome: string }): FaturaBanco => ({
  cliente_id: x.id, total: 100, saldo_anterior: 0, situacao: 'pronta', bloqueada: false, sem_preco: 0, enviada_em: null,
  reenviar: false, cliente: { nome: x.nome, contato: [{ nome: `Pagador ${x.nome}`, principal_paga: true }] },
  pagamento: [], ...x,
})
const base = (extra: Partial<dados.DadosFechamento> = {}, resumo: Partial<dados.Resumo> = {}): dados.DadosFechamento => ({
  resumo: { mes: '2026-11-01', fechado: false, fechado_em: null, faturas: 3, bloqueadas: 0, sem_preco: 0, pendentes: [], ...resumo },
  faturas: [
    fat({ id: 'f1', nome: 'Priscila', cliente: { nome: 'Priscila', torre: 'T2', apto: '31', condominio: { nome: 'Domo' }, contato: [{ nome: 'Pagador Priscila', principal_paga: true }] } }),
    fat({ id: 'f2', nome: 'Renata', situacao: 'paga', pagamento: [{ valor: 100, estornado_em: null }] }),
    fat({ id: 'f3', nome: 'Paula', situacao: 'enviada', enviada_em: '2026-12-01T10:00:00Z', reenviar: true }),
  ],
  atendimentos: { f1: 4, f2: 2 },
  avisoGerar: null,
  avisoGerarMes: null,
  emAberto: {},
  saldosLancados: [],
  ...extra,
})
const abrir = (url = '/admin/cobrar?mes=2026-11') => render(<MemoryRouter initialEntries={[url]}><CobrarClientes /></MemoryRouter>)

beforeEach(() => vi.resetAllMocks())

describe('Cobrança', () => {
  it('sem mês na URL, abre no mês atual (Thábata 16/12)', async () => {
    d.carregarFechamento.mockResolvedValue(base({}, { mes: '2026-12-01' }))
    abrir('/admin/cobrar')
    expect(await screen.findByRole('heading', { name: 'Cobrança · dezembro de 2026' })).toBeInTheDocument()
    expect(d.carregarFechamento).toHaveBeenCalledWith('2026-12-01', '2026-12-01')
  })

  it('mês escolhido: números, tabela e situações com rótulo', async () => {
    d.carregarFechamento.mockResolvedValue(base())
    abrir()
    expect(await screen.findByRole('heading', { name: 'Cobrança · novembro de 2026' })).toBeInTheDocument()
    expect(d.carregarFechamento).toHaveBeenCalledWith('2026-11-01', '2026-12-01')
    expect(within(screen.getByRole('group', { name: 'A cobrar no mês' })).getByText('R$ 200,00')).toBeInTheDocument()
    const linhas = within(screen.getByRole('list', { name: 'Faturas' })).getAllByRole('listitem').map((r) => r.textContent)
    expect(linhas[0]).toMatch(/Paula.*Pagador Paula.*enviada.*reenviar/)
    expect(linhas[1]).toMatch(/Priscila.*Domo T2 31.*Pagador Priscila.*4 atend.*R\$ 100,00.*pronta/)   // Tata 22/12: endereço junto
    // a Renata (paga) fica na aba Pagas
    expect(linhas).toHaveLength(2)
    // ninguém em andamento: "Prontas" seria igual a "Todas" e some (Tata 31/12)
    expect(screen.queryByRole('button', { name: /^Prontas/ })).not.toBeInTheDocument()
  })

  it('"Prontas" inclui a paga em parte e só aparece quando há cliente em andamento (Tata 31/12)', async () => {
    d.carregarFechamento.mockResolvedValue(base({ faturas: [
      fat({ id: 'f1', nome: 'Priscila' }),
      fat({ id: 'f2', nome: 'Renata', situacao: 'paga_parcial', pagamento: [{ valor: 40, estornado_em: null }] }),
      fat({ id: 'f3', nome: 'Paula', bloqueada: true }),
    ] }))
    abrir()
    await userEvent.click(await screen.findByRole('button', { name: 'Prontas · 2' }))
    const linhas = within(screen.getByRole('list', { name: 'Faturas' })).getAllByRole('listitem').map((r) => r.textContent)
    expect(linhas).toHaveLength(2)
    expect(linhas[1]).toMatch(/Renata.*R\$ 60,00.*paga parcial/)
    expect(within(screen.getByRole('group', { name: 'Prontas para enviar' })).getByText('2')).toBeInTheDocument()
  })

  it('abas A cobrar, Enviadas e Pagas: cada fatura em uma só, e o envio abre na mesma tela (U87)', async () => {
    d.carregarFechamento.mockResolvedValue(base({ faturas: [
      fat({ id: 'f1', nome: 'Priscila' }),
      fat({ id: 'f2', nome: 'Renata', situacao: 'paga', pagamento: [{ valor: 100, estornado_em: null }] }),
      fat({ id: 'f3', nome: 'Paula', situacao: 'enviada', enviada_em: '2026-12-01T10:00:00Z' }),
    ] }))
    abrir()
    const nomes = () => within(screen.getByRole('list', { name: 'Faturas' })).getAllByRole('link').map((l) => l.textContent)
    await userEvent.click(await screen.findByRole('tab', { name: 'Enviadas · 1' }))
    expect(nomes()).toEqual(['Paula'])
    expect(screen.queryByRole('button', { name: 'Fechar o mês' })).not.toBeInTheDocument()
    await userEvent.click(screen.getByRole('tab', { name: 'Pagas · 1' }))
    expect(nomes()).toEqual(['Renata'])
    expect(screen.getByRole('list', { name: 'Faturas' })).toHaveTextContent('R$ 100,00')
    await userEvent.click(screen.getByRole('tab', { name: 'A cobrar · 1' }))
    expect(nomes()).toEqual(['Priscila'])
    expect(screen.getByRole('link', { name: 'Enviar cobranças' })).toHaveAttribute('href', '/admin/cobrar?enviar=1&mes=2026-11')
  })

  it('pendência impede fechar e mostra por quê, com link para o dia', async () => {
    d.carregarFechamento.mockResolvedValue(base({}, {
      sem_preco: 1, pendentes: [{ id: 'a1', data: '2026-11-28', situacao: 'agendado', cliente: 'Sérgio', van: 'Van 2', previsto: 50, previsto_sem_preco: 1 },
        { id: 'a2', data: '2026-11-29', situacao: 'em_andamento', cliente: 'Rita', van: 'Van 1', previsto: 30, previsto_sem_preco: 0 }], previsto_pendentes: 80,
    }))
    abrir()
    expect(await screen.findByRole('note', { name: 'Por que não fecha' }))
      .toHaveTextContent('2 atendimentos ainda não foram finalizados; 1 serviço está sem preço')
    const fechar = screen.getByRole('button', { name: 'Fechar o mês' })
    expect(fechar).toBeDisabled()
    // Tata 31/12: a lista vem antes; fechar é o último passo
    expect(screen.getByRole('list', { name: 'Faturas' }).compareDocumentPosition(fechar) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(screen.getByRole('link', { name: /28\/11 · Van 2 · Sérgio/ })).toHaveAttribute('href', '/admin?dia=2026-11-28')
    // Thábata 16/12: só o que já aconteceu, por dia, sem previsão; a lista fica recolhida
    expect(screen.getByRole('link', { name: '28/11: 1' })).toHaveAttribute('href', '/admin?dia=2026-11-28')
    expect(screen.queryByText(/previsto/i)).not.toBeInTheDocument()
  })

  it('pendência de hoje em diante (ainda vai acontecer) não aparece no aviso', async () => {
    const hoje = new Date().toLocaleDateString('sv-SE', { timeZone: 'America/Sao_Paulo' })
    d.carregarFechamento.mockResolvedValue(base({}, {
      pendentes: [{ id: 'a1', data: '2026-11-28', situacao: 'agendado', cliente: 'Sérgio', van: 'Van 2' },
        { id: 'a3', data: '2999-01-01', situacao: 'agendado', cliente: 'Futuro', van: 'Van 1' },
        { id: 'a4', data: hoje, situacao: 'agendado', cliente: 'Hoje', van: 'Van 1' },
        { id: 'a5', data: hoje, situacao: 'em_andamento', cliente: 'Hoje em andamento', van: 'Van 3' }],
    }))
    abrir()
    expect(await screen.findByRole('region', { name: 'Antes de enviar' }))
      .toHaveTextContent('1 atendimento de dia que já passou ainda não foi finalizado')
    expect(screen.queryByRole('link', { name: /Futuro/ })).not.toBeInTheDocument()
    expect(screen.queryByRole('link', { name: /Hoje/ })).not.toBeInTheDocument()
  })

  it('sem pendência fecha e recarrega', async () => {
    d.carregarFechamento.mockResolvedValue(base())
    d.fecharMes.mockResolvedValue()
    abrir()
    await userEvent.click(await screen.findByRole('button', { name: 'Fechar o mês' }))
    expect(d.fecharMes).toHaveBeenCalledWith('2026-11-01')
    await waitFor(() => expect(d.carregarFechamento).toHaveBeenCalledTimes(2))
  })

  it('mês fechado mostra "Reabrir", que pede motivo', async () => {
    const u = userEvent.setup()
    d.carregarFechamento.mockResolvedValue(base({}, { fechado: true, fechado_em: '2026-12-01T12:00:00Z' }))
    d.reabrirMes.mockResolvedValue()
    abrir()
    await u.click(await screen.findByRole('button', { name: 'Reabrir' }))
    expect(screen.queryByRole('button', { name: 'Fechar o mês' })).not.toBeInTheDocument()
    const reabrir = screen.getByRole('button', { name: 'Reabrir o mês' })
    expect(reabrir).toBeEnabled()
    await u.type(screen.getByLabelText('Motivo da reabertura (opcional)'), 'Faltou um banho')
    await u.click(reabrir)
    expect(d.reabrirMes).toHaveBeenCalledWith('2026-11-01', 'Faltou um banho')
  })

  it('erro do banco ao fechar aparece em português', async () => {
    d.carregarFechamento.mockResolvedValue(base())
    d.fecharMes.mockRejectedValue(new Error('Não dá para fechar 11/2026: 1 atendimento agendado ou em andamento'))
    abrir()
    await userEvent.click(await screen.findByRole('button', { name: 'Fechar o mês' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Não dá para fechar 11/2026')
  })

  it('saldo de antes do sistema: aparece no cartão do cliente, no filtro e no cartão do mês anterior (U110)', async () => {
    d.carregarFechamento.mockResolvedValue(base({
      faturas: [
        fat({ id: 'f1', nome: 'Priscila' }),
        fat({ id: 'f4', nome: 'Olga', total: 200, bloqueada: true, ajustes: [
          { motivo: 'Saldo de novembro de 2026', valor: 150 }, { motivo: 'Saldo de 2025', valor: 50 }, { motivo: 'Produto: ração', valor: 0 }] }),
      ],
    }, { mes: '2026-12-01' }))
    abrir('/admin/cobrar?mes=2026-12')
    expect(await screen.findByText(/Inclui saldo de antes/)).toHaveTextContent('Inclui saldo de antes: R$ 200,00 (novembro de 2026, 2025)')
    const anterior = within(screen.getByRole('group', { name: 'Novembro ainda em aberto' }))
    expect(anterior.getByText('R$ 200,00')).toBeInTheDocument()
    expect(anterior.getByText('1 cliente')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Com saldo de antes · 1' }))
    const linhas = within(screen.getByRole('list', { name: 'Faturas' })).getAllByRole('listitem')
    expect(linhas).toHaveLength(1)
    expect(linhas[0]).toHaveTextContent('Olga')
  })

  it('quem não pagou o mês anterior entra em "Com saldo de antes"; "Só deste mês" é o resto (Tata 31/12)', async () => {
    d.carregarFechamento.mockResolvedValue(base({
      faturas: [
        fat({ id: 'f1', nome: 'Ana' }),
        fat({ id: 'f2', nome: 'Bia', saldo_anterior: 80 }),
        // pagou 80: quita primeiro o mês anterior, sobra só o deste mês
        fat({ id: 'f3', nome: 'Caio', saldo_anterior: 80, situacao: 'paga_parcial', pagamento: [{ valor: 80, estornado_em: null }] }),
        // pagou 30 dos 80 de antes
        fat({ id: 'f4', nome: 'Davi', saldo_anterior: 80, pagamento: [{ valor: 30, estornado_em: null }] }),
      ],
    }, { mes: '2026-11-01' }))
    abrir()
    const nomes = () => within(screen.getByRole('list', { name: 'Faturas' })).getAllByRole('link').map((l) => l.textContent)
    await userEvent.click(await screen.findByRole('button', { name: 'Só deste mês · 2' }))
    expect(nomes()).toEqual(['Ana', 'Caio'])
    expect(screen.queryByText(/saldo de antes:/)).not.toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Com saldo de antes · 2' }))
    expect(nomes()).toEqual(['Bia', 'Davi'])
    expect(screen.getAllByText(/Inclui saldo de antes/).map((x) => x.textContent)).toEqual([
      'Inclui saldo de antes: R$ 80,00 (até outubro de 2026)', 'Inclui saldo de antes: R$ 50,00 (até outubro de 2026)'])
    const anterior = within(screen.getByRole('group', { name: 'Outubro ainda em aberto' }))
    expect(anterior.getByText('R$ 130,00')).toBeInTheDocument()
    expect(anterior.getByText('2 clientes')).toBeInTheDocument()
  })

  it('no mês do saldo, mostra quem tem saldo lançado e em que fatura ele é cobrado (U110)', async () => {
    d.carregarFechamento.mockResolvedValue(base({
      faturas: [],
      saldosLancados: [
        { faturaId: 'f4', mesFatura: '2026-12-01', cliente: 'Olga', valor: 150, emAberto: 200 },
        { faturaId: 'f5', mesFatura: '2026-12-01', cliente: 'Rui', valor: 80, emAberto: 0 },
      ],
    }))
    abrir()
    const s = within(await screen.findByRole('region', { name: 'Saldos lançados na ficha' }))
    expect(s.getByRole('link', { name: /Olga · fatura de dezembro de 2026\s*R\$\s150,00/ })).toHaveAttribute('href', '/admin/faturas/f4')
    expect(s.getByRole('link', { name: /Rui .*quitada/ })).toBeInTheDocument()
  })
})
