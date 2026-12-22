// Conversa com o servidor de e-mail (SMTP 465 e IMAP 993, TLS direto) usando só Deno.connectTls, sem biblioteca.
// Usado pela Edge Function "email". Porta configurável só para o teste local (servidor falso).
import { aspasImap, enviadosRepetidas, lerPastas, nomeDePasta, papelPeloNome, pastaEnviados, pontoNoInicio, respostaSmtp, utf7Codificar } from './email.ts'
import {
  bytesParaBin, extrairAnexo, imapCompleta, lerCabecalhos, lerEndereco, lerEnderecos, lerFetch, lerMensagem, textoCabecalho,
} from './mime.ts'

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
export async function smtp(host: string, usuario: string, senha: string, envio?: { para: string | string[]; mensagem: string }) {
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
      for (const para of [envio.para].flat()) await comando(`RCPT TO:<${para}>`, [250, 251])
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

/**
 * Cópia na pasta Enviados; falha aqui não desfaz o envio. Sem pasta de enviados na conta, cria "Sent" dentro da caixa de
 * entrada (como o webmail faz) antes de guardar (U115). Devolve o nome da pasta; erro sobe para quem chamou mostrar o motivo.
 */
export async function guardarEnviado(host: string, usuario: string, senha: string, mensagem: string): Promise<string> {
  const imap = await Imap.entrar(host, usuario, senha)
  try {
    const list = await imap.comando('LIST "" "*"')
    let pasta = pastaEnviados(list)
    if (!pasta) {
      pasta = `INBOX${lerPastas(list).separador}Sent`
      await imap.comando(`CREATE ${aspasImap(pasta)}`)
      await imap.comando(`SUBSCRIBE ${aspasImap(pasta)}`).catch(() => { /* opcional */ })
    }
    await imap.comando(`APPEND ${aspasImap(pasta)} (\\Seen)`, mensagem)
    return pasta
  } finally {
    await imap.sair()
  }
}

// ---------------------------------------------------------------- caixa de e-mail
export type ResumoEmail = {
  uid: number; de: { nome: string; email: string }; assunto: string; data: string | null; lido: boolean; tamanho: number
  anexo: boolean
  sinalizada: boolean
}

const POR_PAGINA = 30

/** Abre uma sessão IMAP, roda `fn` e sai, mesmo com erro. */
async function comImap<T>(host: string, usuario: string, senha: string, fn: (imap: Imap) => Promise<T>): Promise<T> {
  const imap = await Imap.entrar(host, usuario, senha)
  try { return await fn(imap) } finally { await imap.sair() }
}

/**
 * Pastas da conta. U115 (Thábata 22/12): não junta nem apaga nada sozinho (antes, abrir o E-mail apagava a pasta de
 * enviados repetida e uma cópia podia falhar no meio). Só avisa quais pastas parecem enviados repetidos.
 */
export const listarPastas = (host: string, usuario: string, senha: string) =>
  comImap(host, usuario, senha, async (imap) => {
    const list = await imap.comando('LIST "" "*"')
    return { ...lerPastas(list), enviados_repetidas: enviadosRepetidas(list)?.repetidas ?? [] }
  })

/** "Juntar em Enviados" (no toque da Thábata): move as mensagens das pastas repetidas para Enviados. NÃO apaga pasta. */
export const juntarEnviados = (host: string, usuario: string, senha: string) =>
  comImap(host, usuario, senha, async (imap) => {
    const juntar = enviadosRepetidas(await imap.comando('LIST "" "*"'))
    let movidas = 0
    if (!juntar) return { movidas }
    for (const pasta of juntar.repetidas) {
      await imap.comando(`SELECT ${aspasImap(pasta)}`)
      const uids = await buscar(imap, 'ALL', null)
      if (uids.length) { await moverNaSessao(imap, uids, juntar.destino); movidas += uids.length }
    }
    return { movidas }
  })

/** Pasta nova dentro da caixa de entrada (como o webmail da Locaweb faz), já assinada. */
export const criarPasta = (host: string, usuario: string, senha: string, nome: string) =>
  comImap(host, usuario, senha, async (imap) => {
    const { pastas, separador } = lerPastas(await imap.comando('LIST "" "*"'))
    const papel = papelPeloNome(nome)
    const igual = papel && pastas.find((p) => p.especial === papel)
    if (igual) throw new Error(`Essa pasta já existe: ${igual.rotulo}.`)
    const caminho = `INBOX${separador}${utf7Codificar(nomeDePasta(nome))}`
    if (pastas.some((p) => p.nome.toLowerCase() === caminho.toLowerCase())) throw new Error('Já existe uma pasta com esse nome.')
    await imap.comando(`CREATE ${aspasImap(caminho)}`)
    await imap.comando(`SUBSCRIBE ${aspasImap(caminho)}`).catch(() => { /* assinar é opcional */ })
    return caminho
  })

/** Termo de busca vai como literal UTF-8 (acentos). Procura em remetente, assunto e texto. */
async function buscar(imap: Imap, faixa: string, busca: string | null | undefined): Promise<number[]> {
  const r = busca
    ? await imap.comando(`UID SEARCH CHARSET UTF-8 ${faixa} TEXT`, busca)
    : await imap.comando(`UID SEARCH ${faixa}`)
  return (/\* SEARCH([\d ]*)/.exec(r)?.[1] ?? '').trim().split(/\s+/).filter(Boolean).map(Number).sort((a, b) => b - a)
}

/** Mensagens de uma pasta (mais novas primeiro), sem marcar como lidas. `antesDe`: uid para paginar; `busca`: texto. */
export const listarCaixa = (host: string, usuario: string, senha: string, pasta: string, busca?: string | null, antesDe?: number | null,
  filtro: 'todas' | 'nao_lidas' | 'sinalizadas' = 'todas') =>
  comImap(host, usuario, senha, async (imap) => {
    const sel = await imap.comando(`EXAMINE ${aspasImap(pasta)}`)
    const total = Number(/\* (\d+) EXISTS/.exec(sel)?.[1] ?? 0)
    const criterio = filtro === 'nao_lidas' ? ' UNSEEN' : filtro === 'sinalizadas' ? ' FLAGGED' : ''
    const uids = total === 0 ? [] : await buscar(imap, `${antesDe ? `UID 1:${antesDe - 1}` : 'ALL'}${criterio}`, busca)
    const pagina = uids.slice(0, POR_PAGINA)
    if (pagina.length === 0) return { mensagens: [] as ResumoEmail[], total, mais: false }
    const r = await imap.comando(`UID FETCH ${pagina.join(',')} (UID FLAGS RFC822.SIZE BODY.PEEK[HEADER.FIELDS (FROM SUBJECT DATE CONTENT-TYPE)])`)
    const mensagens = lerFetch(r).map((it): ResumoEmail => {
      const cabBruto = Object.entries(it).find(([k]) => k.startsWith('BODY['))?.[1]
      const cab = lerCabecalhos(typeof cabBruto === 'string' ? cabBruto : '')
      const flags = Array.isArray(it.FLAGS) ? it.FLAGS : []
      const data = cab.date ? new Date(cab.date) : null
      return {
        uid: Number(it.UID), de: lerEndereco(cab.from ?? ''), assunto: textoCabecalho(cab.subject),
        data: data && !isNaN(data.getTime()) ? data.toISOString() : null,
        lido: flags.some((f) => typeof f === 'string' && f.toLowerCase() === '\\seen'), tamanho: Number(it['RFC822.SIZE'] ?? 0),
        anexo: /multipart\/mixed/i.test(cab['content-type'] ?? ''),
        sinalizada: flags.some((f) => typeof f === 'string' && f.toLowerCase() === '\\flagged'),
      }
    }).sort((a, b) => b.uid - a.uid)
    return { mensagens, total, mais: uids.length > POR_PAGINA }
  })

async function corpoInteiro(imap: Imap, uid: number, peek: boolean): Promise<string | null> {
  const r = await imap.comando(`UID FETCH ${uid} (UID BODY${peek ? '.PEEK' : ''}[])`)
  const it = lerFetch(r).find((x) => Number(x.UID) === uid)
  const corpo = it?.['BODY[]']
  return typeof corpo === 'string' ? corpo : null
}

/** Uma mensagem inteira, já como texto; abrir marca como lida (como no webmail). */
export const lerEmail = (host: string, usuario: string, senha: string, pasta: string, uid: number) =>
  comImap(host, usuario, senha, async (imap) => {
    await imap.comando(`SELECT ${aspasImap(pasta)}`)
    const corpo = await corpoInteiro(imap, uid, false)
    return corpo === null ? null : { uid, ...lerMensagem(corpo) }
  })

export const baixarAnexo = (host: string, usuario: string, senha: string, pasta: string, uid: number, indice: number) =>
  comImap(host, usuario, senha, async (imap) => {
    await imap.comando(`EXAMINE ${aspasImap(pasta)}`)
    const corpo = await corpoInteiro(imap, uid, true)
    return corpo === null ? null : extrairAnexo(corpo, indice)
  })

const FLAGS: Record<'lida' | 'nao_lida' | 'sinalizada' | 'sem_sinal', string> = {
  lida: '+FLAGS.SILENT (\\Seen)', nao_lida: '-FLAGS.SILENT (\\Seen)',
  sinalizada: '+FLAGS.SILENT (\\Flagged)', sem_sinal: '-FLAGS.SILENT (\\Flagged)',
}

/** Marca como lida/não lida ou põe/tira a bandeirinha (\Flagged, a mesma do Outlook e do webmail). */
export const marcarEmails = (host: string, usuario: string, senha: string, pasta: string, uids: number[],
  marca: keyof typeof FLAGS) =>
  comImap(host, usuario, senha, async (imap) => {
    await imap.comando(`SELECT ${aspasImap(pasta)}`)
    await imap.comando(`UID STORE ${uids.join(',')} ${FLAGS[marca]}`)
  })

/** Não lidas de cada pasta (STATUS UNSEEN), para os números ao lado das pastas e no menu. */
export const contarNaoLidas = (host: string, usuario: string, senha: string) =>
  comImap(host, usuario, senha, async (imap) => {
    const { pastas } = lerPastas(await imap.comando('LIST "" "*"'))
    const naoLidas: Record<string, number> = {}
    for (const p of pastas.filter((x) => x.selecionavel && x.especial !== 'lixeira' && x.especial !== 'enviados')) {
      try {
        const r = await imap.comando(`STATUS ${aspasImap(p.nome)} (UNSEEN)`)
        naoLidas[p.nome] = Number(/UNSEEN (\d+)/i.exec(r)?.[1] ?? 0)
      } catch { /* pasta sem STATUS: fica sem número */ }
    }
    return { nao_lidas: naoLidas }
  })

/** Move com MOVE (RFC 6851) quando o servidor tem; senão copia, marca como apagada e limpa só essas (UIDPLUS). */
async function moverNaSessao(imap: Imap, uids: number[], destino: string) {
  const cap = (await imap.comando('CAPABILITY')).toUpperCase()
  const lista = uids.join(',')
  if (/\bMOVE\b/.test(cap)) { await imap.comando(`UID MOVE ${lista} ${aspasImap(destino)}`); return }
  await imap.comando(`UID COPY ${lista} ${aspasImap(destino)}`)
  await imap.comando(`UID STORE ${lista} +FLAGS.SILENT (\\Deleted)`)
  await imap.comando(/\bUIDPLUS\b/.test(cap) ? `UID EXPUNGE ${lista}` : 'EXPUNGE')
}

export const moverEmails = (host: string, usuario: string, senha: string, pasta: string, uids: number[], destino: string) =>
  comImap(host, usuario, senha, async (imap) => {
    await imap.comando(`SELECT ${aspasImap(pasta)}`)
    await moverNaSessao(imap, uids, destino)
  })

/** Apagar = ir para a Lixeira. Já na Lixeira (ou sem Lixeira), apaga de vez. */
export const apagarEmails = (host: string, usuario: string, senha: string, pasta: string, uids: number[]) =>
  comImap(host, usuario, senha, async (imap) => {
    const lixeira = lerPastas(await imap.comando('LIST "" "*"')).pastas.find((p) => p.especial === 'lixeira')?.nome
    await imap.comando(`SELECT ${aspasImap(pasta)}`)
    if (lixeira && lixeira !== pasta) { await moverNaSessao(imap, uids, lixeira); return { definitivo: false } }
    const cap = (await imap.comando('CAPABILITY')).toUpperCase()
    const lista = uids.join(',')
    await imap.comando(`UID STORE ${lista} +FLAGS.SILENT (\\Deleted)`)
    await imap.comando(/\bUIDPLUS\b/.test(cap) ? `UID EXPUNGE ${lista}` : 'EXPUNGE')
    return { definitivo: true }
  })

/** Só as pastas do usuário (sem papel especial) podem ser renomeadas ou apagadas. */
function pastaDoUsuario(list: string, pasta: string) {
  const { pastas, separador } = lerPastas(list)
  const p = pastas.find((x) => x.nome === pasta)
  if (!p) throw new Error('Pasta: Essa pasta não existe mais.')
  if (p.especial) throw new Error(`Pasta: A pasta ${p.rotulo} é do sistema e não pode ser mudada.`)
  const filhas = pastas.some((x) => x.nome.startsWith(`${pasta}${separador}`))
  return { pastas, separador, filhas }
}

/** Renomeia mantendo a pasta no mesmo lugar (mesma pasta de cima). */
export const renomearPasta = (host: string, usuario: string, senha: string, pasta: string, nome: string) =>
  comImap(host, usuario, senha, async (imap) => {
    const { pastas, separador } = pastaDoUsuario(await imap.comando('LIST "" "*"'), pasta)
    const i = pasta.lastIndexOf(separador)
    const novo = `${i >= 0 ? pasta.slice(0, i + 1) : ''}${utf7Codificar(nomeDePasta(nome))}`
    if (pastas.some((p) => p.nome.toLowerCase() === novo.toLowerCase())) throw new Error('Já existe uma pasta com esse nome.')
    await imap.comando(`RENAME ${aspasImap(pasta)} ${aspasImap(novo)}`)
    await imap.comando(`UNSUBSCRIBE ${aspasImap(pasta)}`).catch(() => { /* opcional */ })
    await imap.comando(`SUBSCRIBE ${aspasImap(novo)}`).catch(() => { /* opcional */ })
    return novo
  })

/** Apaga a pasta; as mensagens dela vão antes para a Lixeira (nada se perde de uma vez). */
export const apagarPasta = (host: string, usuario: string, senha: string, pasta: string) =>
  comImap(host, usuario, senha, async (imap) => {
    const list = await imap.comando('LIST "" "*"')
    const { pastas, filhas } = pastaDoUsuario(list, pasta)
    if (filhas) throw new Error('Pasta: Essa pasta tem outras pastas dentro. Apague as de dentro primeiro.')
    const lixeira = pastas.find((p) => p.especial === 'lixeira')?.nome
    const sel = await imap.comando(`SELECT ${aspasImap(pasta)}`)
    let movidas = 0
    if (Number(/\* (\d+) EXISTS/.exec(sel)?.[1] ?? 0) > 0) {
      if (!lixeira) throw new Error('Pasta: A pasta não está vazia e não achei a Lixeira. Mova as mensagens antes.')
      const uids = await buscar(imap, 'ALL', null)
      if (uids.length) { await moverNaSessao(imap, uids, lixeira); movidas = uids.length }
    }
    await imap.comando('EXAMINE INBOX')   // sai da pasta antes de apagar
    await imap.comando(`DELETE ${aspasImap(pasta)}`)
    await imap.comando(`UNSUBSCRIBE ${aspasImap(pasta)}`).catch(() => { /* opcional */ })
    return { movidas_para_lixeira: movidas }
  })

// ---------------------------------------------------------------- rascunhos e endereços

async function pastaRascunhos(imap: Imap): Promise<string> {
  const p = lerPastas(await imap.comando('LIST "" "*"')).pastas.find((x) => x.especial === 'rascunhos')?.nome
  if (!p) throw new Error('Pasta: Não achei a pasta Rascunhos na conta de e-mail.')
  return p
}

async function tirarDaPasta(imap: Imap, pasta: string, uid: number) {
  await imap.comando(`SELECT ${aspasImap(pasta)}`)
  const cap = (await imap.comando('CAPABILITY')).toUpperCase()
  await imap.comando(`UID STORE ${uid} +FLAGS.SILENT (\\Deleted)`)
  await imap.comando(/\bUIDPLUS\b/.test(cap) ? `UID EXPUNGE ${uid}` : 'EXPUNGE')
}

/** Guarda em Rascunhos (marcado como rascunho) e tira a versão anterior, se houver. */
export const guardarRascunho = (host: string, usuario: string, senha: string, mensagem: string, substitui?: number | null) =>
  comImap(host, usuario, senha, async (imap) => {
    const pasta = await pastaRascunhos(imap)
    await imap.comando(`APPEND ${aspasImap(pasta)} (\\Draft \\Seen)`, mensagem)
    if (substitui) await tirarDaPasta(imap, pasta, substitui)
    return pasta
  })

/** Depois de enviar um rascunho, ele sai de Rascunhos. */
export const apagarRascunho = (host: string, usuario: string, senha: string, uid: number) =>
  comImap(host, usuario, senha, async (imap) => tirarDaPasta(imap, await pastaRascunhos(imap), uid))

export type Endereco = { nome: string; email: string; vezes: number }

/** Quem escreveu para a conta e para quem ela escreveu (últimas 300 da Caixa de entrada e de Enviados). */
export const coletarEnderecos = (host: string, usuario: string, senha: string) =>
  comImap(host, usuario, senha, async (imap) => {
    const enviados = lerPastas(await imap.comando('LIST "" "*"')).pastas.find((p) => p.especial === 'enviados')?.nome
    const mapa = new Map<string, Endereco>()
    for (const pasta of ['INBOX', ...(enviados ? [enviados] : [])]) {
      const sel = await imap.comando(`EXAMINE ${aspasImap(pasta)}`)
      const total = Number(/\* (\d+) EXISTS/.exec(sel)?.[1] ?? 0)
      if (!total) continue
      const r = await imap.comando(`FETCH ${Math.max(1, total - 299)}:${total} (BODY.PEEK[HEADER.FIELDS (FROM TO CC)])`)
      for (const it of lerFetch(r)) {
        const bruto = Object.entries(it).find(([k]) => k.startsWith('BODY['))?.[1]
        const cab = lerCabecalhos(typeof bruto === 'string' ? bruto : '')
        for (const e of [cab.from, cab.to, cab.cc].flatMap((v) => lerEnderecos(v ?? ''))) {
          if (!e.email || e.email === usuario.toLowerCase()) continue
          const atual = mapa.get(e.email)
          if (atual) { atual.vezes++; if (!atual.nome && e.nome) atual.nome = e.nome } else mapa.set(e.email, { ...e, vezes: 1 })
        }
      }
    }
    return [...mapa.values()].sort((a, b) => b.vezes - a.vezes).slice(0, 1000)
  })
