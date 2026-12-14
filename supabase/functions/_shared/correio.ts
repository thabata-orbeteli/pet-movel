// Conversa com o servidor de e-mail (SMTP 465 e IMAP 993, TLS direto) usando só Deno.connectTls, sem biblioteca.
// Usado pela Edge Function "email". Porta configurável só para o teste local (servidor falso).
import { aspasImap, pastaEnviados, pontoNoInicio, respostaSmtp } from './email.ts'

export const PORTAS = { smtp: 465, imap: 993 }
const TEMPO_LIMITE = 20_000
const cod = new TextEncoder()

/** Conexão TLS com leitura por resposta completa (SMTP) ou por linha com tag (IMAP). */
class Conexao {
  private buffer = ''
  private dec = new TextDecoder()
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
      this.buffer += this.dec.decode(pedaco.subarray(0, n), { stream: true })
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
    const fim = new RegExp(`(^|\\r\\n)${tag} (OK|NO|BAD)[^\\r\\n]*\\r\\n$`)
    if (literal !== undefined) {
      await this.c.escrever(`${tag} ${linha} {${cod.encode(literal).length}}\r\n`)
      const r0 = await this.c.ler((b) => (/(^|\r\n)\+[^\r\n]*\r\n$/.test(b) || fim.test(b) ? b : null))
      if (fim.test(r0)) throw new Error(`IMAP ${r0.trim()}`)
      await this.c.escrever(`${literal}\r\n`)
    } else {
      await this.c.escrever(`${tag} ${linha}\r\n`)
    }
    const r = await this.c.ler((b) => (fim.test(b) ? b : null))
    const m = fim.exec(r)!
    if (m[2] !== 'OK') throw new Error(`IMAP ${r.slice(m.index).trim()}`)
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

