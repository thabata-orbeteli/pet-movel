// Leitura de e-mail sem biblioteca: respostas do IMAP e mensagens MIME. Puro (sem Deno nem rede), testado no Vitest
// por web/src/lib/mime.test.ts. "Binário" aqui = string com um caractere por byte (0–255), como chega do servidor.

const dec = (charset: string | undefined, bytes: Uint8Array) => {
  const c = (charset ?? 'utf-8').trim().toLowerCase().replace(/^"|"$/g, '')
  try { return new TextDecoder(c === 'us-ascii' ? 'utf-8' : c).decode(bytes) } catch { return new TextDecoder('utf-8').decode(bytes) }
}
export const binParaBytes = (s: string) => Uint8Array.from(s, (ch) => ch.charCodeAt(0) & 0xff)
export const bytesParaBin = (b: Uint8Array) => {
  let s = ''
  for (let i = 0; i < b.length; i += 8192) s += String.fromCharCode(...b.subarray(i, i + 8192))
  return s
}

// ---------------------------------------------------------------- IMAP

/** A resposta ao comando `tag` chegou inteira? Pula os literais {n} pelo tamanho, para não confundir com o texto deles. */
export function imapCompleta(buf: string, tag: string): { status: 'OK' | 'NO' | 'BAD'; linha: string } | null {
  let i = 0
  while (i < buf.length) {
    const fim = buf.indexOf('\r\n', i)
    if (fim < 0) return null
    const linha = buf.slice(i, fim)
    const lit = /\{(\d+)\}$/.exec(linha)
    if (lit) { i = fim + 2 + Number(lit[1]); continue }
    if (linha.startsWith(`${tag} `)) {
      const st = linha.slice(tag.length + 1, tag.length + 4).replace(/ $/, '')
      return { status: (['OK', 'NO', 'BAD'].includes(st) ? st : 'BAD') as 'OK' | 'NO' | 'BAD', linha }
    }
    i = fim + 2
  }
  return null
}

type Item = string | null | Item[]

/** Lê os itens de cada "* n FETCH (...)": devolve um mapa nome → valor (texto, lista ou literal). */
export function lerFetch(buf: string): Record<string, Item>[] {
  const saida: Record<string, Item>[] = []
  let i = 0
  const pular = () => { while (buf[i] === ' ') i++ }
  function valor(): Item {
    pular()
    const c = buf[i]
    if (c === '(') {
      i++
      const lista: Item[] = []
      for (;;) {
        pular()
        if (buf[i] === ')') { i++; return lista }
        if (i >= buf.length) return lista
        lista.push(valor())
      }
    }
    if (c === '"') {
      i++
      let s = ''
      while (i < buf.length && buf[i] !== '"') { if (buf[i] === '\\') i++; s += buf[i++] }
      i++
      return s
    }
    if (c === '{') {
      const f = buf.indexOf('}', i)
      const n = Number(buf.slice(i + 1, f))
      const ini = f + 3   // "}\r\n"
      i = ini + n
      return buf.slice(ini, ini + n)
    }
    // átomo; BODY[...] pode ter espaços e parênteses dentro dos colchetes
    let s = ''
    let colchete = 0
    while (i < buf.length) {
      const ch = buf[i]
      if (ch === '[') colchete++
      if (ch === ']') colchete--
      if (colchete === 0 && (ch === ' ' || ch === ')' || ch === '(' || ch === '\r')) break
      s += ch
      i++
    }
    return s.toUpperCase() === 'NIL' ? null : s
  }
  const re = /\* \d+ FETCH \(/g
  let m: RegExpExecArray | null
  while ((m = re.exec(buf))) {
    i = m.index + m[0].length
    const itens: Record<string, Item> = {}
    for (;;) {
      pular()
      if (buf[i] === ')' || i >= buf.length) break
      const nome = valor()
      if (typeof nome !== 'string') break
      itens[nome.toUpperCase().replace(/\.PEEK/, '')] = valor()
    }
    saida.push(itens)
    re.lastIndex = i
  }
  return saida
}

// ---------------------------------------------------------------- cabeçalhos

/** "=?UTF-8?B?...?=" e "=?ISO-8859-1?Q?...?=" viram texto. */
export function decodificarPalavras(s: string): string {
  return s
    .replace(/(=\?[^?]+\?[BbQq]\?[^?]*\?=)\s+(?==\?)/g, '$1')
    .replace(/=\?([^?]+)\?([BbQq])\?([^?]*)\?=/g, (_, cs: string, enc: string, txt: string) => {
      try {
        const bin = enc.toUpperCase() === 'B'
          ? atob(txt)
          : txt.replace(/_/g, ' ').replace(/=([0-9A-Fa-f]{2})/g, (_x, h: string) => String.fromCharCode(parseInt(h, 16)))
        return dec(cs.split('*')[0], binParaBytes(bin))
      } catch {
        return txt
      }
    })
}

/** Cabeçalhos (binário) → mapa em minúsculas, linhas dobradas juntadas. Valor ainda codificado. */
export function lerCabecalhos(bloco: string): Record<string, string> {
  const h: Record<string, string> = {}
  for (const linha of bloco.replace(/\r?\n[ \t]+/g, ' ').split(/\r?\n/)) {
    const p = linha.indexOf(':')
    if (p <= 0) continue
    const k = linha.slice(0, p).trim().toLowerCase()
    if (!(k in h)) h[k] = linha.slice(p + 1).trim()
  }
  return h
}

/** Texto de cabeçalho para mostrar: palavras codificadas e acentos crus (UTF-8) resolvidos. */
export const textoCabecalho = (v: string | undefined) => (v ? decodificarPalavras(dec('utf-8', binParaBytes(v))) : '')

/** Parâmetro de cabeçalho (charset, boundary, name, filename). */
export function parametro(v: string | undefined, nome: string): string | undefined {
  if (!v) return undefined
  const m = new RegExp(`(?:^|;)\\s*${nome}\\*?=\\s*("([^"]*)"|[^;\\s]+)`, 'i').exec(v)
  if (!m) return undefined
  const bruto = m[2] ?? m[1]
  const rfc2231 = /^([^']*)'[^']*'(.*)$/.exec(bruto)     // name*=utf-8''nome%20com%20acento
  if (rfc2231) {
    try { return dec(rfc2231[1] || 'utf-8', binParaBytes(unescape(rfc2231[2]))) } catch { return rfc2231[2] }
  }
  return bruto
}

/** "Fulana <f@x.com>" → { nome, email } */
export function lerEndereco(v: string): { nome: string; email: string } {
  const t = textoCabecalho(v)
  const m = /^\s*"?([^"<]*?)"?\s*<([^>]+)>/.exec(t)
  if (m) return { nome: m[1].trim(), email: m[2].trim().toLowerCase() }
  return { nome: '', email: t.trim().toLowerCase() }
}

/** Lista "A <a@x>, \"B, C\" <b@x>, c@x" → endereços (vírgula dentro de aspas não separa). */
export function lerEnderecos(v: string): { nome: string; email: string }[] {
  const t = textoCabecalho(v)
  const partes: string[] = []
  let atual = ''
  let aspas = false
  let angulo = false
  for (const ch of t) {
    if (ch === '"') aspas = !aspas
    else if (ch === '<') angulo = true
    else if (ch === '>') angulo = false
    if ((ch === ',' || ch === ';') && !aspas && !angulo) { partes.push(atual); atual = '' } else atual += ch
  }
  partes.push(atual)
  return partes.map((p) => p.trim()).filter((p) => p.includes('@')).map((p) => {
    const m = /^\s*"?([^"<]*?)"?\s*<([^>]+)>/.exec(p)
    return m ? { nome: m[1].trim(), email: m[2].trim().toLowerCase() } : { nome: '', email: p.replace(/[<>]/g, '').trim().toLowerCase() }
  })
}

// ---------------------------------------------------------------- corpo

function decodificarCorpo(bin: string, cte: string | undefined): Uint8Array {
  const e = (cte ?? '').trim().toLowerCase()
  if (e === 'base64') {
    try { return binParaBytes(atob(bin.replace(/[^A-Za-z0-9+/=]/g, ''))) } catch { return binParaBytes(bin) }
  }
  if (e === 'quoted-printable') {
    return binParaBytes(bin.replace(/=\r?\n/g, '').replace(/=([0-9A-Fa-f]{2})/g, (_, h: string) => String.fromCharCode(parseInt(h, 16))))
  }
  return binParaBytes(bin)
}

const ENTIDADES: Record<string, string> = { nbsp: ' ', amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" }
/** HTML → texto simples (nada de HTML é mostrado no app). */
export function htmlParaTexto(html: string): string {
  return html
    .replace(/<(script|style|head)[\s\S]*?<\/\1>/gi, '')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|div|tr|li|h\d|table|blockquote)>/gi, '\n')
    .replace(/<li[^>]*>/gi, '• ')
    .replace(/<[^>]+>/g, '')
    .replace(/&(#\d+|#x[0-9a-f]+|[a-z]+);/gi, (x, n: string) =>
      n[0] === '#' ? String.fromCodePoint(n[1] === 'x' || n[1] === 'X' ? parseInt(n.slice(2), 16) : Number(n.slice(1)))
        : ENTIDADES[n.toLowerCase()] ?? x)
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
}

export type EmailLido = {
  de: { nome: string; email: string }; para: string; assunto: string; data: string | null
  message_id: string | null; texto: string; anexos: AnexoLido[]
  /** endereços, para responder a todos e continuar rascunhos */
  para_lista: { nome: string; email: string }[]; cc: { nome: string; email: string }[]; cco: { nome: string; email: string }[]
  /** HTML original (o app mostra numa moldura isolada, sem scripts e sem imagens de fora até pedir) */
  html: string | null
}
export type AnexoLido = { indice: number; nome: string; tipo: string; tamanho: number }
type ParteAnexo = AnexoLido & { corpo: string; cte: string | undefined }

/** Mensagem inteira (binário) → texto para ler no app. Prefere text/plain; sem ele, o HTML vira texto. */
export function lerMensagem(bin: string): EmailLido {
  const partes = percorrer(bin)
  const sep = /\r?\n\r?\n/.exec(bin)
  const cab = lerCabecalhos(sep ? bin.slice(0, sep.index) : bin)
  const data = cab.date ? new Date(cab.date) : null
  return {
    de: lerEndereco(cab.from ?? ''),
    para: textoCabecalho(cab.to),
    assunto: textoCabecalho(cab.subject),
    data: data && !isNaN(data.getTime()) ? data.toISOString() : null,
    message_id: /<[^<>\s]+@[^<>\s]+>/.exec(cab['message-id'] ?? '')?.[0] ?? null,
    texto: (partes.plain ?? (partes.html !== null ? htmlParaTexto(partes.html) : '')).replace(/\r\n/g, '\n').trim(),
    anexos: partes.anexos.map(({ corpo: _c, cte: _e, ...a }) => a),
    para_lista: lerEnderecos(cab.to ?? ''), cc: lerEnderecos(cab.cc ?? ''), cco: lerEnderecos(cab.bcc ?? ''),
    html: partes.html,
  }
}

/** Um anexo da mensagem (pela ordem em que aparece), em base64, para baixar. */
export function extrairAnexo(bin: string, indice: number): { nome: string; tipo: string; base64: string } | null {
  const a = percorrer(bin).anexos.find((x) => x.indice === indice)
  if (!a) return null
  const e = (a.cte ?? '').trim().toLowerCase()
  const base64 = e === 'base64' ? a.corpo.replace(/[^A-Za-z0-9+/=]/g, '') : btoa(bytesParaBin(decodificarCorpo(a.corpo, a.cte)))
  return { nome: a.nome, tipo: a.tipo, base64 }
}

function percorrer(bin: string) {
  const partes = { plain: null as string | null, html: null as string | null, anexos: [] as ParteAnexo[] }
  function visitar(parte: string, profundidade: number) {
    const sep = /\r?\n\r?\n/.exec(parte)
    const cab = lerCabecalhos(sep ? parte.slice(0, sep.index) : parte)
    const corpo = sep ? parte.slice(sep.index + sep[0].length) : ''
    const ct = cab['content-type'] ?? 'text/plain'
    const tipo = ct.split(';')[0].trim().toLowerCase()
    const disp = cab['content-disposition'] ?? ''
    const nome = parametro(disp, 'filename') ?? parametro(ct, 'name')
    if (tipo.startsWith('multipart/') && profundidade < 10) {
      const b = parametro(ct, 'boundary')
      if (!b) return
      const pedacos = corpo.split(new RegExp(`\\r?\\n?--${b.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`))
      for (const p of pedacos.slice(1)) {
        if (p.startsWith('--')) break
        visitar(p.replace(/^[ \t]*\r?\n/, ''), profundidade + 1)
      }
      return
    }
    if (/^attachment/i.test(disp) || (nome && !tipo.startsWith('text/')) || tipo === 'message/rfc822') {
      const cte = cab['content-transfer-encoding']
      const tamanho = (cte ?? '').trim().toLowerCase() === 'base64' ? Math.floor(corpo.replace(/[^A-Za-z0-9+/]/g, '').length * 3 / 4) : corpo.length
      partes.anexos.push({ indice: partes.anexos.length, nome: textoCabecalho(nome) || (tipo === 'message/rfc822' ? 'mensagem.eml' : 'anexo'), tipo, tamanho, corpo, cte })
      return
    }
    if (tipo === 'text/plain' && partes.plain === null) partes.plain = dec(parametro(ct, 'charset'), decodificarCorpo(corpo, cab['content-transfer-encoding']))
    else if (tipo === 'text/html' && partes.html === null) partes.html = dec(parametro(ct, 'charset'), decodificarCorpo(corpo, cab['content-transfer-encoding']))
  }
  visitar(bin, 0)
  return partes
}
