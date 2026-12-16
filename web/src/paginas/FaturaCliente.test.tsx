import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import * as dados from '../dados/fatura'
import FaturaCliente from './FaturaCliente'

vi.mock('../dados/fatura')
vi.mock('../lib/van', async (o) => ({ ...(await o<typeof import('../lib/van')>()), hojeSP: () => '2026-12-03' }))
const d = vi.mocked(dados)

const base = (extra: Partial<dados.FaturaCliente> = {}): dados.DadosFatura => {
  const f: dados.FaturaCliente = {
    id: 'f1', mes: '2026-11-01', total: 300, ajustes: 0, saldo_anterior: 20, situacao: 'pronta', bloqueada: false, sem_preco: 0,
    enviada_em: null, total_enviado: null, saldo_anterior_enviado: null, reenviar: false, token: 'tok123', cliente_id: 'c1',
    cliente: { nome: 'Priscila' }, pagamento: [], ...extra,
  }
  return { ajustes: [], fechado: false, fatura: f, emAberto: f.saldo_anterior + f.total - f.pagamento.filter((p) => !p.estornado_em).reduce((s, p) => s + p.valor, 0),
  seguinte: null,
  dias: [{ atendimentoId: 'a1', data: '2026-11-03', linhas: [
    { itemId: 'i1', pet: 'Thor', servico: 'Banho', valor: 150, ajustado: false },
    { itemId: 'i2', pet: 'Lulu', servico: 'Banho', valor: 150, ajustado: true },
  ] }],
  maisRecente: true,
} }
const abrir = () => render(
  <MemoryRouter initialEntries={['/admin/faturas/f1']}>
    <Routes><Route path="/admin/faturas/:id" element={<FaturaCliente />} /></Routes>
  </MemoryRouter>,
)
beforeEach(() => vi.resetAllMocks())

describe('Fatura do cliente', () => {
  it('atendimentos com valor, saldo anterior, em aberto e link da página', async () => {
    d.carregarFatura.mockResolvedValue(base())
    abrir()
    expect(await screen.findByRole('heading', { name: 'Priscila' })).toBeInTheDocument()
    expect(d.carregarFatura).toHaveBeenCalledWith('f1')
    const at = within(screen.getByRole('region', { name: 'Atendimentos' }))
    expect(at.getByText('Terça, 3/11')).toBeInTheDocument()
    expect(at.getByText('Lulu · banho (ajustado)')).toBeInTheDocument()
    const conta = within(screen.getByRole('region', { name: 'Conta' }))
    expect(conta.getByText('Saldo anterior').nextSibling).toHaveTextContent('R$ 20,00')
    expect(conta.getByText('Em aberto').nextSibling).toHaveTextContent('R$ 320,00')
    expect(screen.getByText(/\/f\/tok123$/)).toBeInTheDocument()
  })

  it('baixa parcial mostra o saldo', async () => {
    const u = userEvent.setup()
    d.carregarFatura.mockResolvedValueOnce(base()).mockResolvedValueOnce(base({
      situacao: 'paga_parcial',
      pagamento: [{ id: 'p1', valor: 200, data: '2026-12-02', origem: 'carlos', obs: 'Pix', conferido_em: '2026-12-02T10:00:00Z', estornado_em: null, estorno_motivo: null }],
    }))
    d.darBaixa.mockResolvedValue()
    abrir()
    await u.click(await screen.findByRole('button', { name: 'Dar baixa' }))
    const g = within(screen.getByRole('group', { name: 'Dar baixa' }))
    await u.clear(g.getByLabelText('Valor recebido'))
    await u.type(g.getByLabelText('Valor recebido'), '200')
    await u.clear(g.getByLabelText('Data do pagamento'))
    await u.type(g.getByLabelText('Data do pagamento'), '2026-12-02')
    await u.type(g.getByLabelText('Observação'), 'Pix')
    // Thábata 16/12: sem dizer como pagou, não guarda
    await u.click(g.getByRole('button', { name: 'Guardar baixa' }))
    expect(d.darBaixa).not.toHaveBeenCalled()
    expect(await screen.findByText('Diga como o cliente pagou: Pix ou Dinheiro.')).toBeInTheDocument()
    await u.click(g.getByRole('button', { name: 'Pix' }))
    await u.click(g.getByRole('button', { name: 'Guardar baixa' }))
    expect(d.darBaixa).toHaveBeenCalledWith('f1', 200, '2026-12-02', 'Pix', 'pix')
    expect(await screen.findByText('paga parcial')).toBeInTheDocument()
    const conta = within(screen.getByRole('region', { name: 'Conta' }))
    expect(conta.getByText('Em aberto').nextSibling).toHaveTextContent('R$ 120,00')
  })

  it('confirmar o que a van recebeu muda a situação', async () => {
    const pag = { id: 'p1', valor: 320, data: '2026-12-03', origem: 'van' as const, obs: 'Recebido pela Van 1 (fatura)', conferido_em: null, estornado_em: null, estorno_motivo: null }
    d.carregarFatura.mockResolvedValueOnce(base({ situacao: 'paga_conferir', pagamento: [pag] }))
      .mockResolvedValueOnce(base({ situacao: 'paga', pagamento: [{ ...pag, conferido_em: '2026-12-03T12:00:00Z' }] }))
    d.confirmarPagamento.mockResolvedValue()
    abrir()
    expect(await screen.findByText('paga a conferir')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Confirmar' }))
    expect(d.confirmarPagamento).toHaveBeenCalledWith('p1')
    expect(await screen.findByText('paga')).toBeInTheDocument()
    expect(screen.getByText('conferido')).toBeInTheDocument()
  })

  it('estorno pede motivo', async () => {
    const u = userEvent.setup()
    const pag = { id: 'p1', valor: 100, data: '2026-12-02', origem: 'carlos' as const, obs: null, conferido_em: '2026-12-02T10:00:00Z', estornado_em: null, estorno_motivo: null }
    d.carregarFatura.mockResolvedValue(base({ pagamento: [pag] }))
    d.estornarPagamento.mockResolvedValue()
    abrir()
    await u.click(await screen.findByRole('button', { name: 'Estornar' }))
    const botao = screen.getByRole('button', { name: 'Estornar este pagamento' })
    expect(botao).toBeEnabled()
    await u.type(screen.getByLabelText('Motivo do estorno (opcional)'), 'Pix voltou')
    await u.click(botao)
    await waitFor(() => expect(d.estornarPagamento).toHaveBeenCalledWith('p1', 'Pix voltou'))
  })

  it('alterada depois de enviada mostra "reenviar"; fatura antiga manda dar baixa na seguinte', async () => {
    d.carregarFatura.mockResolvedValue({ ...base({ reenviar: true, enviada_em: '2026-12-01T10:00:00Z', situacao: 'enviada' }),
      maisRecente: false, seguinte: { id: 'f9', mes: '2026-12-01' }, emAberto: 0 })
    abrir()
    expect(await screen.findByText('alterada depois de enviada: reenviar')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Dar baixa' })).not.toBeInTheDocument()
    // R49: em aberto vem do banco (baixa dada na fatura seguinte já quitou esta) e há link para a mais recente
    expect(within(screen.getByRole('region', { name: 'Conta' })).getByText('Em aberto').nextSibling).toHaveTextContent('R$ 0,00')
    expect(screen.getByRole('link', { name: 'Dar baixa na fatura de 12/2026' })).toHaveAttribute('href', '/admin/faturas/f9')
  })

  it('ajuste à mão na fatura: lista, soma na conta e o desconto vai negativo (S09)', async () => {
    const u = userEvent.setup()
    const dadosAj = base({ total: 450, ajustes: 150 })
    dadosAj.ajustes = [{ id: 'aj1', valor: 150, motivo: 'saldo de dezembro', created_at: '2027-01-05T10:00:00Z', criado_por: 'Carlos' }]
    d.carregarFatura.mockResolvedValue(dadosAj)
    d.ajustarFatura.mockResolvedValue()
    render(<MemoryRouter initialEntries={['/admin/faturas/f1']}><Routes><Route path="/admin/faturas/:id" element={<FaturaCliente />} /></Routes></MemoryRouter>)
    const sec = within(await screen.findByRole('region', { name: 'Ajustes da fatura' }))
    expect(sec.getByText(/saldo de dezembro/)).toBeInTheDocument()
    expect(sec.getByText('+ R$ 150,00')).toBeInTheDocument()
    const conta = within(screen.getByRole('region', { name: 'Conta' }))
    expect(conta.getByText('Serviços do mês').nextSibling).toHaveTextContent('R$ 300,00')
    expect(conta.getByText('Ajustes').nextSibling).toHaveTextContent('R$ 150,00')

    await u.click(sec.getByRole('button', { name: 'Ajustar a fatura' }))
    await u.click(sec.getByRole('button', { name: 'Guardar ajuste' }))
    expect(sec.getByRole('alert')).toHaveTextContent('Diga o valor do ajuste.')
    await u.type(sec.getByLabelText('Valor do ajuste'), '20')
    await u.click(sec.getByRole('checkbox', { name: /desconto/ }))
    await u.type(sec.getByLabelText('Motivo (o cliente vê; opcional)'), 'desconto combinado')
    await u.click(sec.getByRole('button', { name: 'Guardar ajuste' }))
    await waitFor(() => expect(d.ajustarFatura).toHaveBeenCalledWith('c1', '2026-11-01', -20, 'desconto combinado'))
  })

  it('mês fechado não deixa ajustar', async () => {
    const x = base()
    x.fechado = true
    d.carregarFatura.mockResolvedValue(x)
    render(<MemoryRouter initialEntries={['/admin/faturas/f1']}><Routes><Route path="/admin/faturas/:id" element={<FaturaCliente />} /></Routes></MemoryRouter>)
    expect(await screen.findByText('Mês fechado: reabra o mês para ajustar.')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Ajustar a fatura' })).not.toBeInTheDocument()
  })
})
