import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import * as dados from '../dados/email'
import Email from './Email'

vi.mock('../dados/email')
const d = vi.mocked(dados)

beforeEach(() => {
  vi.resetAllMocks()
  d.listarEmails.mockResolvedValue({
    total: 2, mais: false, mensagens: [
      { uid: 9, de: { nome: 'Maria', email: 'maria@exemplo.com' }, assunto: 'Horário de sábado', data: '2026-12-14T13:05:00Z', lido: false, tamanho: 10 },
      { uid: 7, de: { nome: '', email: 'jose@exemplo.com' }, assunto: '', data: null, lido: true, tamanho: 10 },
    ],
  })
  d.lerEmail.mockResolvedValue({
    uid: 9, de: { nome: 'Maria', email: 'maria@exemplo.com' }, para: 'falecom', assunto: 'Horário de sábado',
    data: '2026-12-14T13:05:00Z', message_id: '<m9@exemplo.com>', texto: 'Tem horário sábado?', anexos: ['foto.jpg'],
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
    expect(d.lerEmail).toHaveBeenCalledWith(9)
    expect(msg.getByText('Tem horário sábado?')).toBeInTheDocument()
    expect(msg.getByText(/foto\.jpg/)).toBeInTheDocument()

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
})
