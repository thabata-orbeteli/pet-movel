// Regras puras da Edge Function "email" (sem Deno nem rede), testadas no Vitest por web/src/lib/email.test.ts.
// O envio sai pelo SMTP da Locaweb (porta 465, TLS direto; o Supabase bloqueia 25 e 587) e a cópia vai para a pasta
// Enviados pelo IMAP (porta 993).

export const LIMITE_TEXTO = 50_000
export const LIMITE_ASSUNTO = 200

const EMAIL = /^[^@\s<>"]+@[^@\s<>"]+\.[^@\s<>"]+$/

export const emailValido = (e: string) => EMAIL.test(e) && e.length <= 254

export type PedidoEmail =
  | { acao: 'testar' }
  | { acao: 'enviar'; para: string; assunto: string; texto: string; responde_a?: string | null }
  | { acao: 'listar'; antes_de?: number | null }
  | { acao: 'ler'; uid: number }

export function validarPedidoEmail(corpo: unknown): { pedido: PedidoEmail } | { erro: string } {
  const c = (corpo ?? {}) as Record<string, unknown>
  const texto = (v: unknown) => (typeof v === 'string' ? v.trim() : '')
  const inteiro = (v: unknown) => (typeof v === 'number' && Number.isInteger(v) && v > 0 ? v : null)
  if (c.acao === 'testar') return { pedido: { acao: 'testar' } }
  if (c.acao === 'enviar') {
    const para = texto(c.para).toLowerCase()
    if (!emailValido(para)) return { erro: 'E-mail do destinatário inválido.' }
    const assunto = texto(c.assunto).replace(/[\r\n]+/g, ' ')
    if (!assunto) return { erro: 'Informe o assunto.' }
    if (assunto.length > LIMITE_ASSUNTO) return { erro: 'Assunto longo demais.' }
    const corpoTexto = typeof c.texto === 'string' ? c.texto : ''
    if (!corpoTexto.trim()) return { erro: 'O e-mail está vazio.' }
    if (corpoTexto.length > LIMITE_TEXTO) return { erro: 'Texto longo demais.' }
    const responde = texto(c.responde_a)
    // Message-ID de quem respondemos: só o formato <algo@algo>, para não abrir brecha de cabeçalho
    const respondeA = /^<[^<>\s]+@[^<>\s]+>$/.test(responde) ? responde : null
    return { pedido: { acao: 'enviar', para, assunto, texto: corpoTexto, responde_a: respondeA } }
  }
  if (c.acao === 'listar') return { pedido: { acao: 'listar', antes_de: inteiro(c.antes_de) } }
  if (c.acao === 'ler') {
    const uid = inteiro(c.uid)
    if (!uid) return { erro: 'Mensagem inválida.' }
    return { pedido: { acao: 'ler', uid } }
  }
  return { erro: 'Ação inválida.' }
}

// ---------------------------------------------------------------- montar a mensagem (RFC 5322 + MIME)

function base64Utf8(s: string): string {
  const bytes = new TextEncoder().encode(s)
  let bin = ''
  for (const b of bytes) bin += String.fromCharCode(b)
  return btoa(bin)
}

/** Cabeçalho com acento: =?UTF-8?B?...?= (só quando precisa). */
export function cabecalhoCodificado(s: string): string {
  // deno-lint-ignore no-control-regex
  return /^[\x20-\x7e]*$/.test(s) ? s : `=?UTF-8?B?${base64Utf8(s)}?=`
}

const quebrar76 = (s: string) => s.replace(/.{1,76}/g, '$&\r\n')

export type Mensagem = {
  de: string; nomeDe: string; para: string; assunto: string; texto: string
  data: Date; messageId: string; respondeA?: string | null
}

const DIAS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
const MESES = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
const dd = (n: number) => String(n).padStart(2, '0')
/** Data no formato do e-mail, em UTC: "Mon, 14 Dec 2026 17:05:06 +0000" */
export const dataEmail = (d: Date) =>
  `${DIAS[d.getUTCDay()]}, ${dd(d.getUTCDate())} ${MESES[d.getUTCMonth()]} ${d.getUTCFullYear()} ` +
  `${dd(d.getUTCHours())}:${dd(d.getUTCMinutes())}:${dd(d.getUTCSeconds())} +0000`

/** Mensagem pronta (texto simples UTF-8 em base64, linhas com CRLF). */
export function montarMensagem(m: Mensagem): string {
  const nome = cabecalhoCodificado(m.nomeDe.replace(/["\r\n]/g, ''))
  const linhas = [
    `From: "${nome}" <${m.de}>`,
    `To: <${m.para}>`,
    `Subject: ${cabecalhoCodificado(m.assunto)}`,
    `Date: ${dataEmail(m.data)}`,
    `Message-ID: ${m.messageId}`,
    ...(m.respondeA ? [`In-Reply-To: ${m.respondeA}`, `References: ${m.respondeA}`] : []),
    'MIME-Version: 1.0',
    'Content-Type: text/plain; charset=UTF-8',
    'Content-Transfer-Encoding: base64',
  ]
  const corpo = quebrar76(base64Utf8(m.texto.replace(/\r?\n/g, '\r\n')))
  return `${linhas.join('\r\n')}\r\n\r\n${corpo}`
}

/** Linhas que começam com ponto ganham outro ponto (o SMTP usa "." sozinho como fim). */
export const pontoNoInicio = (msg: string) => msg.replace(/(^|\r\n)\./g, '$1..')

/** Resposta SMTP completa? (última linha "250 texto", não "250-texto") */
export function respostaSmtp(buffer: string): { codigo: number; texto: string } | null {
  const linhas = buffer.split('\r\n')
  if (linhas.length < 2) return null
  const ultima = linhas[linhas.length - 2]
  const m = /^(\d{3})(?: (.*))?$/.exec(ultima)
  if (!m) return null
  return { codigo: Number(m[1]), texto: buffer.trim() }
}

/** Erro do servidor de e-mail em português, sem detalhes técnicos para o Carlos. */
export function erroAmigavel(e: unknown): string {
  const msg = e instanceof Error ? e.message : String(e)
  if (/535|authentication|AUTHENTICATIONFAILED|LOGIN failed/i.test(msg)) return 'A Locaweb recusou o login do e-mail: confira a senha nos segredos do Supabase.'
  if (/não configurado/.test(msg)) return msg
  if (/^IMAP/.test(msg)) return 'A caixa de e-mail não respondeu como esperado. Tente de novo.'
  if (/55\d/.test(msg)) return 'A Locaweb recusou o destinatário. Confira o e-mail.'
  if (/timed out|timeout|connect|refused|os error/i.test(msg)) return 'Não deu para falar com o servidor da Locaweb agora. Tente de novo em alguns minutos.'
  return 'Não deu certo com o e-mail. Tente de novo.'
}

/** Nome da pasta de enviados na resposta do LIST do IMAP (marcador \Sent ou nomes comuns). */
export function pastaEnviados(list: string): string | null {
  const pastas: { nome: string; sent: boolean }[] = []
  for (const linha of list.split('\r\n')) {
    const m = /^\* LIST \(([^)]*)\) (?:"[^"]*"|NIL) (?:"((?:[^"\\]|\\.)*)"|(\S+))$/i.exec(linha)
    if (m) pastas.push({ nome: (m[2] ?? m[3]).replace(/\\(.)/g, '$1'), sent: /\\Sent\b/i.test(m[1]) })
  }
  const marcada = pastas.find((p) => p.sent)
  if (marcada) return marcada.nome
  const comuns = ['INBOX.Sent', 'Sent', 'INBOX.Enviados', 'Enviados', 'Sent Items', 'INBOX.Sent Items']
  for (const c of comuns) {
    const achou = pastas.find((p) => p.nome.toLowerCase() === c.toLowerCase())
    if (achou) return achou.nome
  }
  return null
}

/** Nome de pasta entre aspas para comandos IMAP. */
export const aspasImap = (s: string) => `"${s.replace(/(["\\])/g, '\\$1')}"`
