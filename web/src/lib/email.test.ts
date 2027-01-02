import { describe, expect, it } from 'vitest'
import {
  lerPastas, utf7Codificar, utf7Decodificar, nomeDePasta, papelPeloNome, enviadosRepetidas,
  cabecalhoCodificado, dataEmail, emailValido, erroAmigavel, montarMensagem, pastaEnviados, pontoNoInicio,
  respostaSmtp, validarPedidoEmail,
} from '../../../supabase/functions/_shared/email.ts'

describe('validarPedidoEmail', () => {
  it('U115: guardar_enviado valida como envio e juntar_enviados não leva nada', () => {
    expect(validarPedidoEmail({ acao: 'juntar_enviados' })).toEqual({ pedido: { acao: 'juntar_enviados' } })
    const g = validarPedidoEmail({ acao: 'guardar_enviado', para: 'a@b.com', assunto: 'Oi', texto: 'x' })
    expect('pedido' in g && g.pedido.acao).toBe('guardar_enviado')
    expect(validarPedidoEmail({ acao: 'guardar_enviado', para: '', assunto: 'Oi', texto: 'x' })).toHaveProperty('erro')
  })
  it('aceita testar e um envio válido, normalizando o destinatário', () => {
    expect(validarPedidoEmail({ acao: 'testar' })).toEqual({ pedido: { acao: 'testar' } })
    expect(validarPedidoEmail({ acao: 'enviar', para: ' Ana@Exemplo.com ', assunto: 'Fatura\r\nBcc: x@y.z', texto: 'Oi' }))
      .toEqual({ pedido: { acao: 'enviar', para: ['ana@exemplo.com'], cc: [], cco: [], assunto: 'Fatura Bcc: x@y.z', texto: 'Oi', responde_a: null, rascunho_uid: null } })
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
    expect(validarPedidoEmail({ acao: 'ler', uid: 12 })).toEqual({ pedido: { acao: 'ler', pasta: 'INBOX', uid: 12 } })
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

describe('pastas', () => {
  it('UTF-7 modificado ida e volta', () => {
    expect(utf7Decodificar('INBOX.Itens Exclu&AO0-dos')).toBe('INBOX.Itens Excluídos')
    expect(utf7Codificar('Fornecedores São Paulo & cia')).toBe('Fornecedores S&AOM-o Paulo &- cia')
    expect(utf7Decodificar(utf7Codificar('Ração/Fatura 2026 ç'))).toBe('Ração/Fatura 2026 ç')
  })
  it('lê o LIST com papéis pelo marcador ou pelo nome, em ordem', () => {
    const list = '* LIST (\\HasChildren) "." "INBOX"\r\n* LIST (\\HasNoChildren) "." "INBOX.Clientes"\r\n' +
      '* LIST (\\HasNoChildren) "." "INBOX.Itens Exclu&AO0-dos"\r\n* LIST (\\HasNoChildren \\Sent) "." "INBOX.Sent"\r\n' +
      '* LIST (\\Noselect) "." "Publico"\r\nA2 OK\r\n'
    const { pastas, separador } = lerPastas(list)
    expect(separador).toBe('.')
    expect(pastas.map((p) => [p.rotulo, p.especial])).toEqual([
      ['Caixa de entrada', 'entrada'], ['Enviados', 'enviados'], ['Lixeira', 'lixeira'], ['Clientes', null], ['Publico', null],
    ])
    expect(pastas.find((p) => p.rotulo === 'Publico')?.selecionavel).toBe(false)
  })
  it('pasta de enviados: "Enviadas" é reconhecida e a marcada pelo servidor vale mais que o nome', () => {
    expect(lerPastas('* LIST (\\HasNoChildren) "." "INBOX.Enviadas"\r\n').pastas.map((p) => [p.rotulo, p.especial]))
      .toEqual([['Enviados', 'enviados']])
    const list = '* LIST (\\HasNoChildren) "." "INBOX.Mensagens enviadas"\r\n* LIST (\\HasNoChildren \\Sent) "." "INBOX.Sent"\r\n'
    expect(lerPastas(list).pastas.map((p) => [p.nome, p.rotulo, p.especial])).toEqual([
      ['INBOX.Sent', 'Enviados', 'enviados'], ['INBOX.Mensagens enviadas', 'Mensagens enviadas', null],
    ])
    expect(pastaEnviados(list)).toBe('INBOX.Sent')
  })
  it('pasta "Rascunho" (no singular, sem marcador) é a de Rascunhos; com uma marcada \\Drafts, vale a marcada', () => {
    const list = '* LIST (\\HasNoChildren) "." "INBOX.Rascunho"\r\n'
    expect(lerPastas(list).pastas.map((p) => [p.nome, p.rotulo, p.especial])).toEqual([['INBOX.Rascunho', 'Rascunhos', 'rascunhos']])
    expect(papelPeloNome('rascunho')).toBe('rascunhos')
    expect(lerPastas(list + '* LIST (\\HasNoChildren \\Drafts) "." "INBOX.Drafts"\r\n').pastas.map((p) => [p.nome, p.rotulo, p.especial]))
      .toEqual([['INBOX.Drafts', 'Rascunhos', 'rascunhos'], ['INBOX.Rascunho', 'Rascunho', null]])
  })
  it('nomes de pasta com a primeira letra maiúscula e a pasta "enviadas" repetida para juntar', () => {
    expect(nomeDePasta('clientes')).toBe('Clientes')
    expect(nomeDePasta('clientes/vip')).toBe('Clientes/Vip')
    expect(nomeDePasta('Ração')).toBe('Ração')
    expect(lerPastas('* LIST (\\HasNoChildren) "." "INBOX.fornecedores"\r\n').pastas[0].rotulo).toBe('Fornecedores')
    expect(papelPeloNome(' Enviadas ')).toBe('enviados')
    expect(papelPeloNome('Clientes')).toBeNull()
    const list = '* LIST (\\HasNoChildren \\Sent) "." "INBOX.Sent"\r\n* LIST (\\HasNoChildren) "." "INBOX.enviadas"\r\n' +
      '* LIST (\\HasNoChildren) "." "INBOX.Clientes"\r\n'
    expect(enviadosRepetidas(list)).toEqual({ destino: 'INBOX.Sent', repetidas: ['INBOX.enviadas'] })
    expect(lerPastas(list).pastas.map((p) => p.rotulo)).toEqual(['Enviados', 'Clientes', 'Enviadas'])
    expect(enviadosRepetidas('* LIST (\\HasNoChildren \\Sent) "." "INBOX.Sent"\r\n')).toBeNull()
    // com pasta dentro não junta (não apaga nada de dentro)
    expect(enviadosRepetidas(list + '* LIST (\\HasNoChildren) "." "INBOX.enviadas.2025"\r\n')?.repetidas ?? []).toEqual([])
  })
  it('valida as ações novas', () => {
    expect(validarPedidoEmail({ acao: 'criar_pasta', nome: 'Clientes VIP' })).toEqual({ pedido: { acao: 'criar_pasta', nome: 'Clientes VIP' } })
    expect(validarPedidoEmail({ acao: 'criar_pasta', nome: 'a/b' })).toHaveProperty('erro')
    expect(validarPedidoEmail({ acao: 'mover', pasta: 'INBOX', uids: [1, 2], destino: 'INBOX.Clientes' }))
      .toEqual({ pedido: { acao: 'mover', pasta: 'INBOX', uids: [1, 2], destino: 'INBOX.Clientes' } })
    expect(validarPedidoEmail({ acao: 'mover', pasta: 'INBOX', uids: [1], destino: 'INBOX' })).toHaveProperty('erro')
    expect(validarPedidoEmail({ acao: 'apagar', pasta: 'X\r\nA1 LOGOUT', uids: [1] })).toHaveProperty('erro')
    expect(validarPedidoEmail({ acao: 'apagar', pasta: 'INBOX', uids: [] })).toHaveProperty('erro')
    expect(validarPedidoEmail({ acao: 'listar', busca: ' cobrança ' })).toEqual({ pedido: { acao: 'listar', pasta: 'INBOX', busca: 'cobrança', antes_de: null, filtro: 'todas' } })
    expect(validarPedidoEmail({ acao: 'renomear_pasta', pasta: 'INBOX.A', nome: 'B' })).toEqual({ pedido: { acao: 'renomear_pasta', pasta: 'INBOX.A', nome: 'B' } })
    expect(validarPedidoEmail({ acao: 'renomear_pasta', pasta: 'INBOX', nome: 'B' })).toHaveProperty('erro')
    expect(validarPedidoEmail({ acao: 'apagar_pasta', pasta: 'INBOX' })).toHaveProperty('erro')
    expect(validarPedidoEmail({ acao: 'apagar_pasta', pasta: 'INBOX.A' })).toEqual({ pedido: { acao: 'apagar_pasta', pasta: 'INBOX.A' } })
    expect(validarPedidoEmail({ acao: 'marcar', pasta: 'INBOX', uids: [1, 2], marca: 'sinalizada' }))
      .toEqual({ pedido: { acao: 'marcar', pasta: 'INBOX', uids: [1, 2], marca: 'sinalizada' } })
    expect(validarPedidoEmail({ acao: 'marcar', pasta: 'INBOX', uids: [1], marca: 'apagada' })).toHaveProperty('erro')
    expect(validarPedidoEmail({ acao: 'contagens' })).toEqual({ pedido: { acao: 'contagens' } })
    expect(validarPedidoEmail({ acao: 'listar', filtro: 'sinalizadas' })).toMatchObject({ pedido: { filtro: 'sinalizadas' } })
    expect(validarPedidoEmail({ acao: 'listar', filtro: 'qualquer' })).toMatchObject({ pedido: { filtro: 'todas' } })
    expect(validarPedidoEmail({ acao: 'anexo', uid: 3, indice: 0 })).toEqual({ pedido: { acao: 'anexo', pasta: 'INBOX', uid: 3, indice: 0 } })
  })
  it('anexos do envio: nome limpo, base64 válido e limite de tamanho', () => {
    const ok = validarPedidoEmail({ acao: 'enviar', para: 'a@b.com', assunto: 'x', texto: 'y', anexos: [{ nome: 'recibo".pdf', tipo: 'application/pdf', base64: 'JVBERg==' }] })
    expect(ok).toMatchObject({ pedido: { anexos: [{ nome: 'recibo.pdf', tipo: 'application/pdf', base64: 'JVBERg==' }] } })
    expect(validarPedidoEmail({ acao: 'enviar', para: 'a@b.com', assunto: 'x', texto: 'y', anexos: [{ nome: 'a', base64: '***' }] })).toHaveProperty('erro')
    const grande = 'A'.repeat(10 * 1024 * 1024)
    expect(validarPedidoEmail({ acao: 'enviar', para: 'a@b.com', assunto: 'x', texto: 'y', anexos: [{ nome: 'a', base64: grande }] })).toHaveProperty('erro')
  })
  it('mensagem com anexo vira multipart/mixed', () => {
    const m = montarMensagem({ de: 'a@b.com', nomeDe: 'X', para: 'c@d.com', assunto: 'Recibo', texto: 'segue', data: new Date(0),
      messageId: '<3@b.com>', anexos: [{ nome: 'recibo ção.pdf', tipo: 'application/pdf', base64: 'JVBERg==' }] })
    expect(m).toMatch(/Content-Type: multipart\/mixed; boundary="(----=_PetMovel_[^"]+)"/)
    expect(m).toContain('Content-Disposition: attachment; filename="=?UTF-8?B?')
    expect(m).toContain('JVBERg==')
    expect(m.trimEnd()).toMatch(/--$/)
  })
  it('com formatação: texto e HTML lado a lado, dentro do multipart/mixed quando tem anexo', () => {
    const v = validarPedidoEmail({ acao: 'enviar', para: 'a@b.com', assunto: 'x', html: '<b>Oi</b><br>tudo bem?' })
    expect(v).toMatchObject({ pedido: { texto: 'Oi\ntudo bem?', html: '<b>Oi</b><br>tudo bem?' } })
    expect(validarPedidoEmail({ acao: 'enviar', para: 'a@b.com', assunto: 'x', html: '<div><br></div>' })).toEqual({ erro: 'O e-mail está vazio.' })
    const m = montarMensagem({ de: 'a@b.com', nomeDe: 'X', para: 'c@d.com', assunto: 'Oi', texto: 'Oi', html: '<b onclick="x()">Oi</b><script>x()</script>',
      data: new Date(0), messageId: '<4@b.com>', anexos: [{ nome: 'a.pdf', tipo: 'application/pdf', base64: 'JVBERg==' }] })
    expect(m).toMatch(/Content-Type: multipart\/mixed/)
    expect(m).toMatch(/Content-Type: multipart\/alternative; boundary="[^"]+_alt"/)
    const html = /Content-Type: text\/html; charset=UTF-8\r\nContent-Transfer-Encoding: base64\r\n\r\n([A-Za-z0-9+/=\r\n]+)/.exec(m)?.[1] ?? ''
    const decodificado = new TextDecoder().decode(Uint8Array.from(atob(html.replace(/\s/g, '')), (c) => c.charCodeAt(0)))
    expect(decodificado).toContain('<b>Oi</b>')
    expect(decodificado).not.toMatch(/script|onclick/)
    expect(m).toContain('text/plain; charset=UTF-8')
  })
})

