import { describe, expect, it } from 'vitest'
import {
  cabecalhoCodificado, dataEmail, emailValido, erroAmigavel, montarMensagem, pastaEnviados, pontoNoInicio,
  respostaSmtp, validarPedidoEmail,
} from '../../../supabase/functions/_shared/email.ts'

describe('validarPedidoEmail', () => {
  it('aceita testar e um envio válido, normalizando o destinatário', () => {
    expect(validarPedidoEmail({ acao: 'testar' })).toEqual({ pedido: { acao: 'testar' } })
    expect(validarPedidoEmail({ acao: 'enviar', para: ' Ana@Exemplo.com ', assunto: 'Fatura\r\nBcc: x@y.z', texto: 'Oi' }))
      .toEqual({ pedido: { acao: 'enviar', para: 'ana@exemplo.com', assunto: 'Fatura Bcc: x@y.z', texto: 'Oi', responde_a: null } })
  })
  it('recusa destinatário inválido, assunto ou texto vazio e ação desconhecida', () => {
    expect(validarPedidoEmail({ acao: 'enviar', para: 'a@b', assunto: 'x', texto: 'y' })).toHaveProperty('erro')
    expect(validarPedidoEmail({ acao: 'enviar', para: 'a@b.com>\r\nRCPT', assunto: 'x', texto: 'y' })).toHaveProperty('erro')
    expect(validarPedidoEmail({ acao: 'enviar', para: 'a@b.com', assunto: ' ', texto: 'y' })).toHaveProperty('erro')
    expect(validarPedidoEmail({ acao: 'enviar', para: 'a@b.com', assunto: 'x', texto: '  ' })).toHaveProperty('erro')
    expect(validarPedidoEmail({ acao: 'apagar' })).toHaveProperty('erro')
  })
  it('só aceita Message-ID bem formado em responde_a', () => {
    const ok = validarPedidoEmail({ acao: 'enviar', para: 'a@b.com', assunto: 'x', texto: 'y', responde_a: '<abc@d.com>' })
    expect(ok).toMatchObject({ pedido: { responde_a: '<abc@d.com>' } })
    const ruim = validarPedidoEmail({ acao: 'enviar', para: 'a@b.com', assunto: 'x', texto: 'y', responde_a: '<a@b>\r\nBcc: z' })
    expect(ruim).toMatchObject({ pedido: { responde_a: null } })
  })
  it('ler pede uid inteiro positivo', () => {
    expect(validarPedidoEmail({ acao: 'ler', uid: 12 })).toEqual({ pedido: { acao: 'ler', uid: 12 } })
    expect(validarPedidoEmail({ acao: 'ler', uid: '12' })).toHaveProperty('erro')
  })
})

describe('montarMensagem', () => {
  const m = montarMensagem({
    de: 'falecom@exemplo.com', nomeDe: 'Studio Pet Móvel', para: 'ana@exemplo.com', assunto: 'Cobrança de dezembro',
    texto: 'Olá, Ana!\n.\nAté.', data: new Date('2026-12-14T17:05:06Z'), messageId: '<1@exemplo.com>',
  })
  it('monta cabeçalhos com acento codificado e corpo em base64', () => {
    expect(m).toContain('From: "=?UTF-8?B?')
    expect(m).toContain('<falecom@exemplo.com>')
    expect(m).toContain(`Subject: ${cabecalhoCodificado('Cobrança de dezembro')}`)
    expect(m).toContain('Date: Mon, 14 Dec 2026 17:05:06 +0000')
    expect(m).not.toContain('In-Reply-To')
    const corpo = m.split('\r\n\r\n')[1].replace(/\r\n/g, '')
    const texto = new TextDecoder().decode(Uint8Array.from(atob(corpo), (c) => c.charCodeAt(0)))
    expect(texto).toBe('Olá, Ana!\r\n.\r\nAté.')
  })
  it('responde na mesma conversa', () => {
    const r = montarMensagem({ de: 'a@b.com', nomeDe: 'X', para: 'c@d.com', assunto: 'Re: oi', texto: 'ok', data: new Date(0), messageId: '<2@b.com>', respondeA: '<1@d.com>' })
    expect(r).toContain('In-Reply-To: <1@d.com>')
  })
  it('cabeçalho sem acento fica como está', () => {
    expect(cabecalhoCodificado('Fatura')).toBe('Fatura')
    expect(dataEmail(new Date('2026-01-05T03:04:05Z'))).toBe('Mon, 05 Jan 2026 03:04:05 +0000')
  })
})

describe('SMTP e IMAP', () => {
  it('ponto no início da linha vira dois', () => {
    expect(pontoNoInicio('.a\r\nb\r\n.\r\nc')).toBe('..a\r\nb\r\n..\r\nc')
  })
  it('respostaSmtp espera a última linha da resposta', () => {
    expect(respostaSmtp('250-oi\r\n250-SIZE\r\n')).toBeNull()
    expect(respostaSmtp('250-oi\r\n250 OK')).toBeNull()
    expect(respostaSmtp('250-oi\r\n250 OK\r\n')).toMatchObject({ codigo: 250 })
    expect(respostaSmtp('235 ok\r\n')).toMatchObject({ codigo: 235 })
  })
  it('acha a pasta de enviados pelo marcador ou pelo nome', () => {
    const list = '* LIST (\\HasNoChildren) "." "INBOX"\r\n* LIST (\\HasNoChildren \\Sent) "." "INBOX.Enviados"\r\nA2 OK\r\n'
    expect(pastaEnviados(list)).toBe('INBOX.Enviados')
    expect(pastaEnviados('* LIST (\\HasNoChildren) "/" Sent\r\nA2 OK\r\n')).toBe('Sent')
    expect(pastaEnviados('* LIST () "/" INBOX\r\n')).toBeNull()
  })
  it('erros viram frase para o Carlos', () => {
    expect(erroAmigavel(new Error('SMTP 535 5.7.8 Authentication failed'))).toMatch(/senha/)
    expect(erroAmigavel(new Error('connect timed out'))).toMatch(/Locaweb/)
    expect(emailValido('ana@exemplo.com.br')).toBe(true)
  })
})
