// Conversa com o servidor de e-mail (SMTP 465 e IMAP 993, TLS direto) usando só Deno.connectTls, sem biblioteca.
// Usado pela Edge Function "email". Porta configurável só para o teste local (servidor falso).
import { aspasImap, pastaEnviados, pontoNoInicio, respostaSmtp } from './email.ts'
import { bytesParaBin, imapCompleta, lerCabecalhos, lerEndereco, lerFetch, lerMensagem, textoCabecalho } from './mime.ts'

export const PORTAS = { smtp: 465, imap: 993 }
const TEMPO_LIMITE = 20_000
const cod = new TextEncoder()

/** Conexão TLS com leitura por resposta completa (SMTP) ou por linha com tag (IMAP). */
class Conexao {
  /** binário: um caractere por byte (os literais do IMAP contam bytes) */
  private buffer = ''
  private constructor(private conn: Deno.TlsConn) {}

  static async abrir(host: string, porta: number) {
    const conn = await comPrazo(Deno.connectTls({ hostname: host, port: porta }), 'connect')
    return new Conexao(conn)
  }

  async escrever(s: string) {
    const bytes = cod.encode(s)
    let enviado = 0
    while (enviado < bytes.length) enviado += await this.conn.write(bytes.subarray(enviado))
  }

  /** Lê até `pronto(buffer)` devolver algo; consome o buffer. */
  async ler<T>(pronto: (b: string) => T | null): Promise<T> {
    const pedaco = new Uint8Array(16 * 1024)
    for (;;) {
      const r = pronto(this.buffer)
      if (r !== null) { this.buffer = ''; return r }
      const n = await comPrazo(this.conn.read(pedaco), 'timeout')
      if (n === null) throw new Error('connection closed')
      this.buffer += bytesParaBin(pedaco.subarray(0, n))
    }
  }

  fechar() { try { this.conn.close() } catch { /* já fechada */ } }
}

function comPrazo<T>(p: Promise<T>, nome: string): Promise<T> {
  let t: ReturnType<typeof setTimeout> | undefined
  return Promise.race([
    p.finally(() => clearTimeout(t)),
    new Promise<T>((_, rej) => { t = setTimeout(() => rej(new Error(`${nome} timed out`)), TEMPO_LIMITE) }),
  ])
}

// ---------------------------------------------------------------- SMTP
export async function smtp(host: string, usuario: string, senha: string, envio?: { para: string; mensagem: string }) {
  const c = await Conexao.abrir(host, PORTAS.smtp)
  const esperar = async (ok: number[]) => {
    const r = await c.ler(respostaSmtp)
    if (!ok.includes(r.codigo)) throw new Error(`SMTP ${r.texto}`)
    return r
  }
  const comando = async (linha: string, ok: number[]) => { await c.escrever(`${linha}\r\n`); return await esperar(ok) }
  const b64 = (s: string) => btoa(String.fromCharCode(...cod.encode(s)))
  try {
    await esperar([220])
    await comando(`EHLO ${usuario.split('@')[1] ?? 'localhost'}`, [250])
    await comando('AUTH LOGIN', [334])
    await comando(b64(usuario), [334])
    await comando(b64(senha), [235])
    if (envio) {
      await comando(`MAIL FROM:<${usuario}>`, [250])
      await comando(`RCPT TO:<${envio.para}>`, [250, 251])
      await comando('DATA', [354])
      await c.escrever(`${pontoNoInicio(envio.mensagem)}\r\n.\r\n`)
      await esperar([250])
    }
    await c.escrever('QUIT\r\n')
    await esperar([221]).catch(() => { /* fecha de qualquer jeito */ })
  } finally {
    c.fechar()
  }
}

// ---------------------------------------------------------------- IMAP
export class Imap {
  private n = 0
  private constructor(private c: Conexao) {}

  static async entrar(host: string, usuario: string, senha: string) {
    const c = await Conexao.abrir(host, PORTAS.imap)
    const imap = new Imap(c)
    await c.ler((b) => (b.includes('\r\n') ? b : null))           // saudação "* OK ..."
    await imap.comando(`LOGIN ${aspasImap(usuario)} ${aspasImap(senha)}`)
    return imap
  }

  /** Manda um comando e devolve tudo que veio até "tag OK". `literal`: dados enviados após o "+". */
  async comando(linha: string, literal?: string): Promise<string> {
    const tag = `A${++this.n}`
    if (literal !== undefined) {
      await this.c.escrever(`${tag} ${linha} {${cod.encode(literal).length}}\r\n`)
      const r0 = await this.c.ler((b) => (/(^|\r\n)\+[^\r\n]*\r\n$/.test(b) || imapCompleta(b, tag) ? b : null))
      const antes = imapCompleta(r0, tag)
      if (antes) throw new Error(`IMAP ${antes.linha}`)
      await this.c.escrever(`${literal}\r\n`)
    } else {
      await this.c.escrever(`${tag} ${linha}\r\n`)
    }
    let fim: ReturnType<typeof imapCompleta> = null
    const r = await this.c.ler((b) => ((fim = imapCompleta(b, tag)) ? b : null))
    if (fim!.status !== 'OK') throw new Error(`IMAP ${fim!.linha}`)
    return r
  }

  async sair() {
    try { await this.comando('LOGOUT') } catch { /* tanto faz */ } finally { this.c.fechar() }
  }
}

/** Cópia na pasta Enviados; falha aqui não desfaz o envio. */
export async function guardarEnviado(host: string, usuario: string, senha: string, mensagem: string) {
  const imap = await Imap.entrar(host, usuario, senha)
  try {
    const pasta = pastaEnviados(await imap.comando('LIST "" "*"'))
    if (!pasta) return false
    await imap.comando(`APPEND ${aspasImap(pasta)} (\\Seen)`, mensagem)
    return true
  } finally {
    await imap.sair()
  }
}


// ---------------------------------------------------------------- caixa de entrada
export type ResumoEmail = {
  uid: number; de: { nome: string; email: string }; assunto: string; data: string | null; lido: boolean; tamanho: number
}

const POR_PAGINA = 30

/** Últimas mensagens da caixa de entrada (mais novas primeiro), sem marcar como lidas. `antesDe`: uid para paginar. */
export async function listarCaixa(host: string, usuario: string, senha: string, antesDe?: number | null) {
  const imap = await Imap.entrar(host, usuario, senha)
  try {
    const sel = await imap.comando('EXAMINE INBOX')
    const total = Number(/\* (\d+) EXISTS/.exec(sel)?.[1] ?? 0)
    const busca = await imap.comando(antesDe ? `UID SEARCH UID 1:${antesDe - 1}` : 'UID SEARCH ALL')
    const uids = (/\* SEARCH([\d ]*)/.exec(busca)?.[1] ?? '').trim().split(/\s+/).filter(Boolean).map(Number)
      .sort((a, b) => b - a)
    const pagina = uids.slice(0, POR_PAGINA)
    if (pagina.length === 0) return { mensagens: [] as ResumoEmail[], total, mais: false }
    const r = await imap.comando(`UID FETCH ${pagina.join(',')} (UID FLAGS RFC822.SIZE BODY.PEEK[HEADER.FIELDS (FROM SUBJECT DATE)])`)
    const mensagens = lerFetch(r).map((it): ResumoEmail => {
      const cabBruto = Object.entries(it).find(([k]) => k.startsWith('BODY['))?.[1]
      const cab = lerCabecalhos(typeof cabBruto === 'string' ? cabBruto : '')
      const flags = Array.isArray(it.FLAGS) ? it.FLAGS : []
      const data = cab.date ? new Date(cab.date) : null
      return {
        uid: Number(it.UID), de: lerEndereco(cab.from ?? ''), assunto: textoCabecalho(cab.subject),
        data: data && !isNaN(data.getTime()) ? data.toISOString() : null,
        lido: flags.some((f) => typeof f === 'string' && f.toLowerCase() === '\\seen'), tamanho: Number(it['RFC822.SIZE'] ?? 0),
      }
    }).sort((a, b) => b.uid - a.uid)
    return { mensagens, total, mais: uids.length > POR_PAGINA }
  } finally {
    await imap.sair()
  }
}

/** Uma mensagem inteira, já como texto; abrir marca como lida (como no webmail). */
export async function lerEmail(host: string, usuario: string, senha: string, uid: number) {
  const imap = await Imap.entrar(host, usuario, senha)
  try {
    await imap.comando('SELECT INBOX')
    const r = await imap.comando(`UID FETCH ${uid} (UID BODY[])`)
    const it = lerFetch(r).find((x) => Number(x.UID) === uid)
    const corpo = it?.['BODY[]']
    if (typeof corpo !== 'string') return null
    return { uid, ...lerMensagem(corpo) }
  } finally {
    await imap.sair()
  }
}
