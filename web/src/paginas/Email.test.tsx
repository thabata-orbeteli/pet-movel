import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import * as dados from '../dados/email'
import Email from './Email'

vi.mock('../dados/email')
const d = vi.mocked(dados)

beforeEach(() => {
  vi.resetAllMocks()
  d.listarPastas.mockResolvedValue({ separador: '.', pastas: [
    { nome: 'INBOX', rotulo: 'Caixa de entrada', especial: 'entrada', selecionavel: true },
    { nome: 'INBOX.Trash', rotulo: 'Lixeira', especial: 'lixeira', selecionavel: true },
    { nome: 'INBOX.Clientes', rotulo: 'Clientes', especial: null, selecionavel: true },
  ] })
  d.moverEmails.mockResolvedValue({ ok: true })
  d.apagarEmails.mockResolvedValue({ ok: true, definitivo: false })
  d.criarPasta.mockResolvedValue({ ok: true, nome: 'INBOX.Fornecedores' })
  d.listarEmails.mockResolvedValue({
    total: 2, mais: false, mensagens: [
      { uid: 9, de: { nome: 'Maria', email: 'maria@exemplo.com' }, assunto: 'Horário de sábado', data: '2026-12-14T13:05:00Z', lido: false, tamanho: 10 },
      { uid: 7, de: { nome: '', email: 'jose@exemplo.com' }, assunto: '', data: null, lido: true, tamanho: 10 },
    ],
  })
  d.lerEmail.mockResolvedValue({
    uid: 9, de: { nome: 'Maria', email: 'maria@exemplo.com' }, para: 'falecom', assunto: 'Horário de sábado',
    data: '2026-12-14T13:05:00Z', message_id: '<m9@exemplo.com>', texto: 'Tem horário sábado?', anexos: [{ indice: 0, nome: 'foto.jpg', tipo: 'image/jpeg', tamanho: 2048 }],
  })
  d.enviarEmail.mockResolvedValue({ ok: true, copia_enviados: true })
})

describe('E-mail da empresa no app', () => {
  it('lista a caixa, abre a mensagem e responde na mesma conversa', async () => {
    const u = userEvent.setup()
    render(<Email />)
    const caixa = within(screen.getByRole('region', { name: 'Caixa de entrada' }))
    expect(await caixa.findByText('Maria')).toBeInTheDocument()
    expect(caixa.getByText('jose@exemplo.com')).toBeInTheDocument()
    expect(caixa.getByText('(sem assunto)')).toBeInTheDocument()

    await u.click(caixa.getByRole('button', { name: /Maria/ }))
    const msg = within(await screen.findByRole('article', { name: 'Mensagem' }))
    expect(d.lerEmail).toHaveBeenCalledWith(9, 'INBOX')
    expect(msg.getByText('Tem horário sábado?')).toBeInTheDocument()
    expect(msg.getByRole('button', { name: 'Baixar foto.jpg (2 KB)' })).toBeInTheDocument()

    await u.click(msg.getByRole('button', { name: 'Responder' }))
    const form = within(screen.getByRole('region', { name: 'Escrever e-mail' }))
    expect(form.getByLabelText('Para')).toHaveValue('maria@exemplo.com')
    expect(form.getByLabelText('Assunto')).toHaveValue('Re: Horário de sábado')
    const texto = form.getByLabelText('Mensagem')
    await u.click(texto)
    await u.keyboard('{Control>}{Home}{/Control}Temos sim!')
    await u.click(form.getByRole('button', { name: 'Enviar' }))
    expect(d.enviarEmail).toHaveBeenCalledWith(expect.objectContaining({
      para: 'maria@exemplo.com', assunto: 'Re: Horário de sábado', responde_a: '<m9@exemplo.com>',
      texto: expect.stringMatching(/^Temos sim![\s\S]*> Tem horário sábado\?$/),
    }))
    expect(await screen.findByRole('status')).toHaveTextContent('Enviado para maria@exemplo.com.')
  })

  it('erro da Locaweb aparece para o Carlos', async () => {
    d.listarEmails.mockRejectedValue(new Error('A Locaweb recusou o login do e-mail: confira a senha nos segredos do Supabase.'))
    render(<Email />)
    expect(await screen.findByRole('alert')).toHaveTextContent('recusou o login')
  })

  it('escrever um e-mail novo pede destinatário válido', async () => {
    const u = userEvent.setup()
    render(<Email />)
    await screen.findByText('Maria')
    await u.click(screen.getByRole('button', { name: 'Escrever' }))
    const form = within(screen.getByRole('region', { name: 'Escrever e-mail' }))
    await u.type(form.getByLabelText('Para'), 'errado@x')
    await u.type(form.getByLabelText('Assunto'), 'Oi')
    await u.type(form.getByLabelText('Mensagem'), 'Teste')
    await u.click(form.getByRole('button', { name: 'Enviar' }))
    expect(screen.getByRole('alert')).toHaveTextContent('E-mail do destinatário inválido.')
    expect(d.enviarEmail).not.toHaveBeenCalled()
  })

  it('escolher mensagens e mover para uma pasta; apagar manda para a Lixeira', async () => {
    const u = userEvent.setup()
    render(<Email />)
    const caixa = within(screen.getByRole('region', { name: 'Caixa de entrada' }))
    await caixa.findByText('Maria')
    await u.click(caixa.getByRole('checkbox', { name: 'Escolher: Horário de sábado' }))
    const grupo = within(caixa.getByRole('group', { name: 'Escolhidas' }))
    await u.click(grupo.getByRole('combobox', { name: 'Mover para' }))
    await u.click(await grupo.findByRole('option', { name: /Clientes/ }))
    expect(d.moverEmails).toHaveBeenCalledWith([9], 'INBOX', 'INBOX.Clientes')
    expect(await screen.findByRole('status')).toHaveTextContent('Mensagem movida para Clientes.')
    expect(caixa.queryByText('Maria')).toBeNull()

    await u.click(caixa.getByRole('checkbox', { name: 'Escolher: (sem assunto)' }))
    await u.click(within(caixa.getByRole('group', { name: 'Escolhidas' })).getByRole('button', { name: 'Apagar' }))
    expect(d.apagarEmails).toHaveBeenCalledWith([7], 'INBOX')
    expect(await screen.findByRole('status')).toHaveTextContent('Mensagem foi para a Lixeira.')
  })

  it('na Lixeira, apagar pede confirmação e apaga de vez', async () => {
    d.apagarEmails.mockResolvedValue({ ok: true, definitivo: true })
    const u = userEvent.setup()
    render(<Email />)
    await u.click(await screen.findByRole('button', { name: 'Lixeira' }))
    expect(d.listarEmails).toHaveBeenLastCalledWith('INBOX.Trash', { busca: '' })
    const caixa = within(screen.getByRole('region', { name: 'Lixeira' }))
    await u.click(await caixa.findByRole('checkbox', { name: 'Escolher: Horário de sábado' }))
    await u.click(caixa.getByRole('button', { name: 'Apagar de vez' }))
    expect(d.apagarEmails).not.toHaveBeenCalled()
    await u.click(caixa.getByRole('button', { name: 'Confirmar: apagar de vez' }))
    expect(d.apagarEmails).toHaveBeenCalledWith([9], 'INBOX.Trash')
  })

  it('busca na pasta e cria pasta nova', async () => {
    const u = userEvent.setup()
    render(<Email />)
    await screen.findByText('Maria')
    await u.type(screen.getByRole('searchbox', { name: 'Buscar' }), 'cobrança{Enter}')
    expect(d.listarEmails).toHaveBeenLastCalledWith('INBOX', { busca: 'cobrança' })
    await u.click(screen.getByRole('button', { name: 'Nova pasta' }))
    await u.type(screen.getByLabelText('Nome da pasta'), 'Fornecedores')
    await u.click(screen.getByRole('button', { name: 'Criar' }))
    expect(d.criarPasta).toHaveBeenCalledWith('Fornecedores')
    expect(await screen.findByRole('status')).toHaveTextContent('Pasta Fornecedores criada.')
    expect(d.listarPastas).toHaveBeenCalledTimes(2)
  })

  it('anexa arquivo no e-mail novo', async () => {
    const u = userEvent.setup()
    render(<Email />)
    await screen.findByText('Maria')
    await u.click(screen.getByRole('button', { name: 'Escrever' }))
    const form = within(screen.getByRole('region', { name: 'Escrever e-mail' }))
    await u.type(form.getByLabelText('Para'), 'ana@exemplo.com')
    await u.type(form.getByLabelText('Assunto'), 'Recibo')
    await u.type(form.getByLabelText('Mensagem'), 'Segue')
    await u.upload(form.getByLabelText(/Anexar arquivos/), new File(['%PDF'], 'recibo.pdf', { type: 'application/pdf' }))
    expect(await form.findByText('recibo.pdf (1 KB)')).toBeInTheDocument()
    await u.click(form.getByRole('button', { name: 'Enviar' }))
    expect(d.enviarEmail).toHaveBeenCalledWith(expect.objectContaining({
      para: 'ana@exemplo.com', anexos: [{ nome: 'recibo.pdf', tipo: 'application/pdf', base64: btoa('%PDF') }],
    }))
  })

  it('pasta do usuário: renomear e apagar (com confirmação); pasta do sistema não mostra os botões', async () => {
    d.renomearPasta.mockResolvedValue({ ok: true, nome: 'INBOX.Clientes VIP' })
    d.apagarPasta.mockResolvedValue({ ok: true, movidas_para_lixeira: 2 })
    const u = userEvent.setup()
    render(<Email />)
    await screen.findByText('Maria')
    expect(screen.queryByRole('button', { name: 'Renomear pasta' })).toBeNull()
    await u.click(screen.getByRole('button', { name: 'Clientes' }))
    await u.click(await screen.findByRole('button', { name: 'Renomear pasta' }))
    const nome = screen.getByLabelText('Novo nome')
    await u.clear(nome)
    await u.type(nome, 'Clientes VIP')
    await u.click(screen.getByRole('button', { name: 'Salvar' }))
    expect(d.renomearPasta).toHaveBeenCalledWith('INBOX.Clientes', 'Clientes VIP')
    expect(await screen.findByRole('status')).toHaveTextContent('Pasta renomeada para Clientes VIP.')

    await u.click(screen.getByRole('button', { name: 'Apagar pasta' }))
    expect(d.apagarPasta).not.toHaveBeenCalled()
    await u.click(screen.getByRole('button', { name: 'Confirmar: apagar pasta' }))
    expect(d.apagarPasta).toHaveBeenCalledWith('INBOX.Clientes VIP')
    expect(await screen.findByRole('status')).toHaveTextContent('Pasta Clientes VIP apagada; 2 mensagens foram para a Lixeira.')
    expect(d.listarEmails).toHaveBeenLastCalledWith('INBOX', { busca: '' })
  })
})

