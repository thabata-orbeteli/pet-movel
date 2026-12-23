import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import * as dados from '../dados/cobranca'
import * as email from '../dados/email'
import * as clientes from '../dados/clientes'
import EnviarCobrancas from './EnviarCobrancas'

vi.mock('../dados/cobranca')
vi.mock('../dados/email')
vi.mock('../dados/clientes')
vi.mock('../lib/van', async (o) => ({ ...(await o<typeof import('../lib/van')>()), hojeSP: () => '2026-12-03' }))
const d = vi.mocked(dados)

const fat = (x: Partial<dados.FaturaCobranca> & { id: string; cliente: string }): dados.FaturaCobranca => ({
  clienteId: x.id, mes: '2026-11-01', emAberto: 300, bloqueada: false, semPreco: 0, enviada: false, reenviar: false,
  pagador: { nome: `${x.cliente} Souza`, whatsapp: '+5511988881234' }, total: 300, saldoAnterior: 0, token: `tok${x.id}`,
  dias: [{ data: '2026-11-03', pets: [{ pet: 'Thor', servicos: ['Banho'], valor: 60 }] }], ajustes: [], ...x,
})
const base = (): dados.DadosCobranca => ({
  chavePix: '19780608000104',
  faturas: [
    fat({ id: 'f1', cliente: 'Priscila' }),
    fat({ id: 'f2', cliente: 'Renata', emAberto: 0 }),
    fat({ id: 'f3', cliente: 'Sérgio', bloqueada: true }),
    fat({ id: 'f4', cliente: 'Fábio', enviada: true }),
    fat({ id: 'f5', cliente: 'Paula', enviada: true, reenviar: true, total: 340, saldoAnterior: 20, emAberto: 360 }),
    fat({ id: 'f6', cliente: 'Bruno', pagador: null }),
  ],
})
const abrir = () => render(<MemoryRouter initialEntries={['/admin/cobrar?enviar=1&mes=2026-11']}><EnviarCobrancas /></MemoryRouter>)
const cliente = (id: string, nome: string, apto: string) => ({
  id, nome, torre: 'L', apto, bairro: null, rua: 'Rua Um', numero: '10', ativo: true, completar_endereco: false, sem_contato: false,
  condominio: { nome: 'Swiss Park', bairro: 'Centro', tipo: 'predio' }, pets: [{ nome: 'Thor' }],
}) as unknown as clientes.ClienteResumo
beforeEach(() => {
  vi.resetAllMocks()
  vi.mocked(clientes).listarClientes.mockResolvedValue([cliente('f1', 'Priscila', '622'), cliente('f5', 'Paula', '131'), cliente('f4', 'Fábio', '45')])
})

describe('Enviar cobranças', () => {
  it('lista só com quem deve (e as a reenviar), um por vez, com o texto pronto', async () => {
    d.carregarCobranca.mockResolvedValue(base())
    abrir()
    expect(await screen.findByText('1 de 2 · novembro')).toBeInTheDocument()
    expect(d.carregarCobranca).toHaveBeenCalledWith('2026-11-01', undefined)
    expect(screen.getByText('Paula · reenviar (mudou depois de enviada)')).toBeInTheDocument()
    const texto = screen.getByRole('textbox') as HTMLTextAreaElement
    await waitFor(() => expect(texto.value).not.toBe(''))
    expect(texto.value).toMatch(/^Olá, Paula!\n\*Fechamento de Novembro\*\n\n- 03\/11 - Thor \(banho\) - R\$ 60,00/)
    expect(texto.value).toContain('Saldo de outubro: R$ 20,00')
    expect(texto.value).toContain('Total: R$ 360,00')
    expect(texto.value).toContain('/f/tokf5')
    expect(screen.getByRole('region', { name: 'Pendências' })).toHaveTextContent('Bruno: sem contato pagador principal com WhatsApp')
  })

  it('fatura com serviço sem preço fica nas pendências, com link para a fatura, e fora da fila (R51)', async () => {
    const b = base()
    b.faturas.push(fat({ id: 'f7', cliente: 'Carla', semPreco: 1 }))
    d.carregarCobranca.mockResolvedValue(b)
    abrir()
    expect(await screen.findByText('1 de 2 · novembro')).toBeInTheDocument()
    const pend = screen.getByRole('region', { name: 'Pendências' })
    expect(pend).toHaveTextContent('Carla: serviço sem preço: preencha o valor')
    expect(within(pend).getByRole('link', { name: 'Carla' })).toHaveAttribute('href', '/admin/faturas/f7')
  })

  it('"Enviei" marca enviada com os valores do texto e avança', async () => {
    d.carregarCobranca.mockResolvedValue(base())
    d.marcarEnviada.mockResolvedValue()
    abrir()
    await userEvent.click(await screen.findByRole('button', { name: 'Enviei · próxima' }))
    expect(d.marcarEnviada).toHaveBeenCalledWith('f5', 340, 20)
    expect(await screen.findByText('2 de 2 · novembro')).toBeInTheDocument()
    expect(screen.getByText('Priscila')).toBeInTheDocument()
  })

  it('pular não marca; texto editado vai para o WhatsApp', async () => {
    const u = userEvent.setup()
    d.carregarCobranca.mockResolvedValue(base())
    abrir()
    await u.click(await screen.findByRole('button', { name: 'Pular esta' }))
    expect(d.marcarEnviada).not.toHaveBeenCalled()
    expect(await screen.findByText('2 de 2 · novembro')).toBeInTheDocument()
    const texto = screen.getByRole('textbox')
    await u.clear(texto)
    await u.type(texto, 'Oi Priscila')
    expect(screen.getByRole('link', { name: 'Abrir no WhatsApp' })).toHaveAttribute('href', 'https://wa.me/5511988881234?text=Oi%20Priscila')
    await u.click(screen.getByRole('button', { name: 'Pular esta' }))
    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('Pronto'))
  })

  it('busca o cliente pelo endereço: a cobrança dele passa na frente e, depois de enviar, a fila segue (Tata 23/12)', async () => {
    const u = userEvent.setup()
    d.carregarCobranca.mockResolvedValue(base())
    d.marcarEnviada.mockResolvedValue()
    abrir()
    const busca = await screen.findByRole('combobox', { name: 'Escolher o cliente' })
    await u.type(busca, 'swiss 622')
    expect(screen.getAllByRole('option')).toHaveLength(1)
    await u.click(screen.getByRole('option', { name: /Priscila/ }))
    const secao = screen.getByRole('region', { name: 'Cobrança' })
    expect(within(secao).getByText('Priscila')).toBeInTheDocument()
    expect(d.marcarEnviada).not.toHaveBeenCalled()
    await u.click(screen.getByRole('button', { name: 'Enviei · próxima' }))
    expect(d.marcarEnviada).toHaveBeenCalledWith('f1', 300, 0)
    expect(await screen.findByText('Paula · reenviar (mudou depois de enviada)')).toBeInTheDocument()
    expect(busca).toHaveValue('')
  })

  it('busca de quem já recebeu abre só a cobrança dele; quem não deve não aparece', async () => {
    const u = userEvent.setup()
    d.carregarCobranca.mockImplementation(async (_m, c) => ({ ...base(), faturas: base().faturas.filter((f) => !c || f.clienteId === c) }))
    abrir()
    const busca = await screen.findByRole('combobox', { name: 'Escolher o cliente' })
    await u.type(busca, 'renata')
    expect(screen.queryByRole('option')).not.toBeInTheDocument()
    await u.clear(busca)
    await u.type(busca, 'fabio')
    expect(await screen.findByRole('option', { name: /já enviada/ })).toBeInTheDocument()
    await u.click(screen.getByRole('option', { name: /Fábio/ }))
    expect(await screen.findByText('Fábio · já enviada antes')).toBeInTheDocument()
    expect(d.carregarCobranca).toHaveBeenLastCalledWith('2026-11-01', 'f4')
  })

  it('erro ao marcar fica na mesma cobrança', async () => {
    d.carregarCobranca.mockResolvedValue(base())
    d.marcarEnviada.mockRejectedValue(new Error('Fatura bloqueada: confira os atendimentos do mês antes de enviar'))
    abrir()
    await userEvent.click(await screen.findByRole('button', { name: 'Enviei · próxima' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Fatura bloqueada')
    expect(screen.getByText('1 de 2 · novembro')).toBeInTheDocument()
  })

  it('com e-mail no pagador, "Enviar por e-mail" manda o texto pelo falecom e marca enviada', async () => {
    const b = base()
    b.faturas[4] = fat({ ...b.faturas[4], pagador: { nome: 'Paula Souza', whatsapp: '+5511988881234', email: 'paula@exemplo.com' } })
    d.carregarCobranca.mockResolvedValue(b)
    d.marcarEnviada.mockResolvedValue()
    vi.mocked(email).enviarEmail.mockResolvedValue({ ok: true, copia_enviados: true })
    const u = userEvent.setup()
    abrir()
    await u.click(await screen.findByRole('button', { name: 'Enviar por e-mail (paula@exemplo.com)' }))
    expect(email.enviarEmail).toHaveBeenCalledWith(expect.objectContaining({
      para: 'paula@exemplo.com', assunto: expect.stringContaining('Cobrança de novembro de 2026'), texto: expect.stringContaining('Olá, Paula!'),
    }))
    await waitFor(() => expect(d.marcarEnviada).toHaveBeenCalledWith('f5', 340, 20))
    expect(await screen.findByText('2 de 2 · novembro')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Enviar por e-mail/ })).toBeNull()
  })

  it('com ?cliente= (Cobrar agora da ficha) mostra só a cobrança desse cliente, mesmo já enviada, com link para todos', async () => {
    const b = base()
    b.faturas = [fat({ id: 'f4', cliente: 'Fábio', enviada: true })]
    d.carregarCobranca.mockResolvedValue(b)
    d.marcarEnviada.mockResolvedValue()
    render(<MemoryRouter initialEntries={['/admin/cobrar?enviar=1&mes=2026-12&cliente=f4']}><EnviarCobrancas /></MemoryRouter>)
    expect(await screen.findByText('Fábio · já enviada antes')).toBeInTheDocument()
    expect(d.carregarCobranca).toHaveBeenCalledWith('2026-12-01', 'f4')
    expect(screen.getByRole('heading', { name: 'Enviar cobrança' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: '← Voltar para Fábio' })).toHaveAttribute('href', '/admin/clientes/f4')
    expect(screen.getByRole('link', { name: /Ver as cobranças de todos os clientes/ })).toHaveAttribute('href', '/admin/cobrar?enviar=1&mes=2026-12')
    expect(screen.queryByRole('button', { name: 'Pular esta' })).toBeNull()
    await userEvent.click(screen.getByRole('button', { name: 'Enviei' }))
    expect(d.marcarEnviada).toHaveBeenCalledWith('f4', 300, 0)
    expect(await screen.findByRole('status')).toHaveTextContent('Pronto: cobrança enviada.')
  })

  it('com ?cliente= sem nada em aberto avisa e deixa ir para a lista de todos', async () => {
    d.carregarCobranca.mockResolvedValue({ chavePix: 'x', faturas: [fat({ id: 'f2', cliente: 'Renata', emAberto: 0 })] })
    render(<MemoryRouter initialEntries={['/admin/cobrar?enviar=1&mes=2026-12&cliente=f2']}><EnviarCobrancas /></MemoryRouter>)
    expect(await screen.findByRole('status')).toHaveTextContent('Nenhuma cobrança de dezembro para enviar a este cliente.')
    expect(screen.getByRole('link', { name: /Ver as cobranças de todos os clientes/ })).toBeInTheDocument()
  })

  it('sem ?mes= abre no mês vigente (dezembro) e o campo Mês troca o mês', async () => {
    d.carregarCobranca.mockResolvedValue({ chavePix: 'x', faturas: [] })
    render(<MemoryRouter initialEntries={['/admin/cobrar?enviar=1']}><EnviarCobrancas /></MemoryRouter>)
    expect(await screen.findByRole('status')).toHaveTextContent('Nenhuma cobrança de dezembro para enviar.')
    expect(d.carregarCobranca).toHaveBeenCalledWith('2026-12-01', undefined)
    expect(screen.getByRole('link', { name: '← Cobrança · dezembro de 2026' })).toHaveAttribute('href', '/admin/cobrar?mes=2026-12')
    const campo = screen.getByLabelText('Mês') as HTMLInputElement
    expect(campo.value).toBe('2026-12')
    expect(campo.max).toBe('2026-12')
    fireEvent.change(campo, { target: { value: '2026-11' } })
    await waitFor(() => expect(d.carregarCobranca).toHaveBeenCalledWith('2026-11-01', undefined))
    expect(await screen.findByRole('link', { name: '← Cobrança · novembro de 2026' })).toBeInTheDocument()
  })
})
