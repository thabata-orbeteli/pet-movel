import { describe, expect, it } from 'vitest'
import {
  decodificarPalavras, extrairAnexo, htmlParaTexto, imapCompleta, lerEndereco, lerFetch, lerMensagem, parametro,
} from '../../../supabase/functions/_shared/mime.ts'
import { quandoEmail, rascunhoResposta } from './caixaEmail'

const bin = (s: string) => String.fromCharCode(...new TextEncoder().encode(s))

describe('IMAP', () => {
  it('a resposta só termina na linha da tag, fora dos literais', () => {
    const corpo = 'linha\r\nA3 OK falso dentro do literal\r\n'
    const r = `* 1 FETCH (UID 9 BODY[] {${corpo.length}}\r\n${corpo})\r\n`
    expect(imapCompleta(r, 'A3')).toBeNull()
    expect(imapCompleta(`${r}A3 OK fetch\r\n`, 'A3')).toMatchObject({ status: 'OK' })
    expect(imapCompleta('A1 NO [AUTHENTICATIONFAILED] x\r\n', 'A1')).toMatchObject({ status: 'NO' })
    expect(imapCompleta('* OK\r\nA1 OK', 'A1')).toBeNull()
  })
  it('lê os itens do FETCH, com literal e BODY[HEADER.FIELDS (...)]', () => {
    const h = 'From: a@b.com\r\n\r\n'
    const r = `* 1 FETCH (UID 7 FLAGS (\\Seen \\Answered) RFC822.SIZE 100 BODY[HEADER.FIELDS (FROM SUBJECT DATE)] {${h.length}}\r\n${h})\r\n` +
      '* 2 FETCH (UID 9 FLAGS () INTERNALDATE "14-Dec-2026 10:00:00 -0300")\r\nA4 OK\r\n'
    const itens = lerFetch(r)
    expect(itens).toHaveLength(2)
    expect(itens[0]).toMatchObject({ UID: '7', FLAGS: ['\\Seen', '\\Answered'], 'RFC822.SIZE': '100', 'BODY[HEADER.FIELDS (FROM SUBJECT DATE)]': h })
    expect(itens[1]).toMatchObject({ UID: '9', FLAGS: [], INTERNALDATE: '14-Dec-2026 10:00:00 -0300' })
  })
})

describe('cabeçalhos', () => {
  it('decodifica palavras B e Q em várias codificações, juntando as vizinhas', () => {
    expect(decodificarPalavras('=?UTF-8?B?Q29icmFuw6dh?= de =?ISO-8859-1?Q?dezembro_=E0_vista?=')).toBe('Cobrança de dezembro à vista')
    expect(decodificarPalavras('=?UTF-8?Q?Jo=C3=A3o?= =?UTF-8?Q?_Silva?=')).toBe('João Silva')
  })
  it('lê endereço com e sem nome', () => {
    expect(lerEndereco('"Ana Souza" <Ana@Exemplo.com>')).toEqual({ nome: 'Ana Souza', email: 'ana@exemplo.com' })
    expect(lerEndereco('ana@exemplo.com')).toEqual({ nome: '', email: 'ana@exemplo.com' })
  })
  it('parâmetros simples, entre aspas e RFC 2231', () => {
    expect(parametro('text/plain; charset="iso-8859-1"', 'charset')).toBe('iso-8859-1')
    expect(parametro("attachment; filename*=utf-8''nota%20fiscal%C3%A7.pdf", 'filename')).toBe('nota fiscalç.pdf')
  })
})

describe('lerMensagem', () => {
  it('texto simples em UTF-8 cru (8bit)', () => {
    const m = lerMensagem(bin('From: Ana <ana@exemplo.com>\r\nSubject: Olá\r\nDate: Mon, 14 Dec 2026 10:00:00 -0300\r\nMessage-ID: <x1@exemplo.com>\r\n\r\nOi, tudo bem?\r\nAté!'))
    expect(m).toMatchObject({ assunto: 'Olá', texto: 'Oi, tudo bem?\nAté!', message_id: '<x1@exemplo.com>', data: '2026-12-14T13:00:00.000Z' })
  })
  it('multipart: prefere text/plain, base64 em latin1, e lista anexos', () => {
    const latin = btoa(String.fromCharCode(...[0x50, 0x72, 0x65, 0xe7, 0x6f])) // "Preço" em latin1
    const msg = 'From: a@b.com\r\nContent-Type: multipart/mixed; boundary="AA"\r\n\r\npreâmbulo\r\n--AA\r\n' +
      'Content-Type: multipart/alternative; boundary=BB\r\n\r\n--BB\r\nContent-Type: text/plain; charset=ISO-8859-1\r\n' +
      `Content-Transfer-Encoding: base64\r\n\r\n${latin}\r\n--BB\r\nContent-Type: text/html\r\n\r\n<b>html</b>\r\n--BB--\r\n` +
      '--AA\r\nContent-Type: image/png; name="=?UTF-8?B?Zm90b8OjLnBuZw==?="\r\nContent-Transfer-Encoding: base64\r\n\r\niVBOR\r\n--AA--\r\n'
    expect(lerMensagem(msg)).toMatchObject({ texto: 'Preço', anexos: [{ indice: 0, nome: 'fotoã.png', tipo: 'image/png', tamanho: 3 }] })
    expect(extrairAnexo(msg, 0)).toEqual({ nome: 'fotoã.png', tipo: 'image/png', base64: 'iVBOR' })
    expect(extrairAnexo(msg, 1)).toBeNull()
  })
  it('só HTML vira texto, sem tags nem script', () => {
    const msg = 'Content-Type: text/html; charset=utf-8\r\nContent-Transfer-Encoding: quoted-printable\r\n\r\n' +
      '<html><head><style>p{}</style></head><body><p>Ol=C3=A1 &amp; tchau</p><script>alert(1)</script><p>Linha=\r\n 2<br>fim</p></body></html>'
    expect(lerMensagem(msg).texto).toBe('Olá & tchau\nLinha 2\nfim')
    expect(htmlParaTexto('<ul><li>a</li><li>b</li></ul>&#233;')).toBe('• a\n• b\né')
  })
})

describe('caixa de e-mail no app', () => {
  it('data no horário de Brasília e resposta com Re: e citação', () => {
    expect(quandoEmail('2026-12-14T13:05:00Z')).toBe('14/12 10:05')
    expect(quandoEmail(null)).toBe('')
    const r = rascunhoResposta({ uid: 1, de: { nome: 'Ana', email: 'ana@exemplo.com' }, para: 'x', assunto: 'Re: Fatura', data: null, message_id: null, texto: 'linha 1\nlinha 2', anexos: [] })
    expect(r).toEqual({ para: 'ana@exemplo.com', cc: '', assunto: 'Re: Fatura', texto: '\n\nAna escreveu:\n> linha 1\n> linha 2' })
  })
})

describe('endereços e composição', async () => {
  const { listaEnderecos, montarMensagem } = await import('../../../supabase/functions/_shared/email.ts')
  const { lerEnderecos } = await import('../../../supabase/functions/_shared/mime.ts')
  const { completarEndereco, filtrarSugestoes, paginaHtml } = await import('./caixaEmail')

  it('lista de destinatários: vírgula, ponto e vírgula, nome <e-mail>, repetidos e inválidos', () => {
    expect(listaEnderecos('Ana <Ana@x.com>; b@y.com, ana@x.com,')).toEqual({ ok: ['ana@x.com', 'b@y.com'] })
    expect(listaEnderecos(['a@x.com', 'ruim'])).toEqual({ invalido: 'ruim' })
    expect(listaEnderecos(undefined)).toEqual({ ok: [] })
  })
  it('lê cabeçalho com vários endereços, vírgula dentro das aspas não separa', () => {
    expect(lerEnderecos('"Souza, Ana" <ana@x.com>, b@y.com')).toEqual([{ nome: 'Souza, Ana', email: 'ana@x.com' }, { nome: '', email: 'b@y.com' }])
  })
  it('Cc vai no cabeçalho; Cco só no rascunho guardado', () => {
    const base = { de: 'f@x.com', nomeDe: 'X', para: ['a@x.com', 'b@x.com'], cc: ['c@x.com'], assunto: 'A', texto: 't', data: new Date(0), messageId: '<1@x.com>' }
    const enviado = montarMensagem(base)
    expect(enviado).toContain('To: <a@x.com>, <b@x.com>')
    expect(enviado).toContain('Cc: <c@x.com>')
    expect(enviado).not.toContain('Bcc')
    expect(montarMensagem({ ...base, ccoRascunho: ['o@x.com'] })).toContain('Bcc: <o@x.com>')
    expect(montarMensagem({ ...base, para: [] })).not.toContain('To:')
  })
  it('sugestões pelo último pedaço digitado, por nome sem acento ou e-mail, sem repetir', () => {
    const todas = [{ nome: 'José', email: 'jose@x.com' }, { nome: 'Joana', email: 'jo@x.com' }, { nome: 'Outro', email: 'jose@x.com' }]
    expect(filtrarSugestoes('jo', todas).map((s) => s.email)).toEqual(['jose@x.com', 'jo@x.com'])
    expect(filtrarSugestoes('jose@x.com, jo', todas).map((s) => s.email)).toEqual(['jo@x.com'])
    expect(filtrarSugestoes('a@x.com, ', todas)).toEqual([])
    expect(completarEndereco('a@x.com, jo', 'jo@x.com')).toBe('a@x.com, jo@x.com, ')
  })
  it('página do HTML: tira meta http-equiv do e-mail (refresh) e bloqueia imagens por padrão', () => {
    const p = paginaHtml('<meta http-equiv="refresh" content="0;url=https://mal.exemplo"><p>oi</p>', false)
    expect(p).not.toContain('mal.exemplo')
    expect(p).toContain("img-src data:;")
  })
})
