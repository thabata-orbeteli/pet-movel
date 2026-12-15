import type { ContatoEmail, EmailLido, Sugestao } from '../dados/email'

/** "14/12 10:05" no horário de Brasília; mensagem sem data fica em branco. */
export function quandoEmail(iso: string | null): string {
  if (!iso) return ''
  const d = new Date(iso)
  const f = new Intl.DateTimeFormat('pt-BR', { timeZone: 'America/Sao_Paulo', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })
  return f.format(d).replace(',', '')
}

/** Assinatura no fim do que o Carlos escreve (antes da mensagem citada). */
export const blocoAssinatura = (assinatura: string | null | undefined) => (assinatura?.trim() ? `\n\n-- \n${assinatura.trim()}` : '')

const prefixado = (prefixo: string, assunto: string) =>
  new RegExp(`^${prefixo}:`, 'i').test(assunto.trim()) ? assunto.trim() : `${prefixo}: ${assunto.trim()}`

const semRepetir = (lista: string[], tirar: string[]) =>
  lista.filter((e, i) => e && !tirar.includes(e) && lista.indexOf(e) === i)

/**
 * Resposta pronta: "Re: assunto" (sem repetir o Re:) e a mensagem original citada embaixo.
 * `todos`: responder a todos (os outros destinatários vão em Cc, menos a própria conta).
 */
export function rascunhoResposta(m: EmailLido, opcoes: { todos?: boolean; conta?: string; assinatura?: string | null } = {}) {
  const quem = m.de.nome || m.de.email
  const citado = m.texto.split('\n').map((l) => `> ${l}`).join('\n')
  const conta = (opcoes.conta ?? '').toLowerCase()
  const cc = opcoes.todos
    ? semRepetir([...(m.para_lista ?? []), ...(m.cc ?? [])].map((e) => e.email.toLowerCase()), [conta, m.de.email.toLowerCase()])
    : []
  return {
    para: m.de.email, cc: cc.join(', '), assunto: prefixado('Re', m.assunto),
    texto: `${blocoAssinatura(opcoes.assinatura)}\n\n${quandoEmail(m.data) ? `Em ${quandoEmail(m.data)}, ` : ''}${quem} escreveu:\n${citado}`,
  }
}

/** Encaminhar: "Fwd: assunto" e um cabeçalho com de/para/data antes do texto original. */
export function rascunhoEncaminhar(m: EmailLido, assinatura?: string | null) {
  const de = m.de.nome ? `${m.de.nome} <${m.de.email}>` : m.de.email
  const para = (m.para_lista ?? []).map((e) => e.email).join(', ') || m.para
  const cabecalho = ['---------- Mensagem encaminhada ----------', `De: ${de}`, `Data: ${quandoEmail(m.data)}`,
    `Assunto: ${m.assunto}`, `Para: ${para}`].join('\n')
  return { para: '', cc: '', assunto: prefixado('Fwd', m.assunto), texto: `${blocoAssinatura(assinatura)}\n\n${cabecalho}\n\n${m.texto}` }
}

/** Sugestões para o último endereço sendo digitado ("ana@x, ma" → procura "ma"). */
export function filtrarSugestoes<T extends { nome: string; email: string }>(valor: string, todas: T[], limite = 8): T[] {
  const ultimo = valor.split(/[,;]/).pop()!.trim().toLowerCase()
  if (!ultimo) return []
  const norm = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
  const t = norm(ultimo)
  const ja = valor.toLowerCase()
  const vistos = new Set<string>()
  return todas.filter((s) => {
    const e = s.email.toLowerCase()
    if (vistos.has(e) || ja.includes(`${e},`) || !(norm(s.nome).includes(t) || e.includes(t))) return false
    vistos.add(e)
    return true
  }).slice(0, limite)
}

/** Troca o último pedaço digitado pelo endereço escolhido e deixa pronto para o próximo. */
export function completarEndereco(valor: string, email: string): string {
  const partes = valor.split(/[,;]/).slice(0, -1).map((p) => p.trim()).filter(Boolean)
  return [...partes, email].join(', ') + ', '
}

/**
 * Página isolada para mostrar o HTML de um e-mail: sem scripts (a moldura não roda nada), links abrem em outra aba
 * e imagens de fora só carregam se o Carlos pedir (imagem remota avisa o remetente que o e-mail foi aberto).
 */
export function paginaHtml(html: string, imagens: boolean): string {
  const politica = `default-src 'none'; style-src 'unsafe-inline'; img-src data:${imagens ? ' https: http:' : ''}; font-src data:`
  return `<!doctype html><html><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="${politica}">` +
    `<base target="_blank"><style>body{font-family:'Source Sans 3',sans-serif;margin:8px;word-wrap:break-word}img{max-width:100%;height:auto}</style>` +
    `</head><body>${html.replace(/<meta[^>]*http-equiv[^>]*>/gi, '')}</body></html>`
}

/** "1,2 MB", "340 KB" */
export function tamanhoArquivo(bytes: number): string {
  if (bytes >= 1024 * 1024) return `${(bytes / 1024 / 1024).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} MB`
  return `${Math.max(1, Math.round(bytes / 1024))} KB`
}

/** Limite da soma dos anexos de um envio (o mesmo da Edge Function). */
export const LIMITE_ANEXOS = 7 * 1024 * 1024

/** Arquivo escolhido → base64 (sem o "data:...;base64,"). */
export function arquivoParaBase64(f: Blob): Promise<string> {
  return new Promise((ok, erro) => {
    const r = new FileReader()
    r.onload = () => ok(String(r.result).replace(/^data:[^,]*,/, ''))
    r.onerror = () => erro(new Error('Não deu para ler o arquivo.'))
    r.readAsDataURL(f)
  })
}

/** Baixa um anexo recebido em base64. */
export function salvarArquivo(nome: string, tipo: string, base64: string) {
  const bin = atob(base64)
  const bytes = Uint8Array.from(bin, (c) => c.charCodeAt(0))
  const url = URL.createObjectURL(new Blob([bytes], { type: tipo || 'application/octet-stream' }))
  const a = document.createElement('a')
  a.href = url
  a.download = nome
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 10_000)
}

/** Contatos de e-mail como sugestões: cada um e, para cada grupo com 2 ou mais, o grupo inteiro. */
export function sugestoesDaAgenda(contatos: ContatoEmail[]): Sugestao[] {
  const grupos = new Map<string, string[]>()
  for (const c of contatos) if (c.grupo) grupos.set(c.grupo, [...(grupos.get(c.grupo) ?? []), c.email])
  return [
    ...[...grupos].filter(([, es]) => es.length > 1)
      .map(([g, es]) => ({ nome: `${g} (todos)`, email: `grupo:${g}`, origem: `${es.length} e-mails`, emails: es })),
    ...contatos.map((c) => ({ nome: c.nome, email: c.email, origem: c.grupo ?? 'contato' })),
  ]
}

/** Selo do anexo (PDF, XML, imagem…) pela extensão ou pelo tipo, com a cor do selo. */
export function seloAnexo(nome: string, tipo: string): { texto: string; cor: string } {
  const ext = /\.([a-z0-9]{1,5})$/i.exec(nome)?.[1]?.toLowerCase() ?? ''
  if (ext === 'pdf' || tipo === 'application/pdf') return { texto: 'PDF', cor: 'bg-red-600' }
  if (ext === 'xml' || /xml/.test(tipo)) return { texto: 'XML', cor: 'bg-orange-600' }
  if (/^(jpe?g|png|gif|webp|heic|bmp)$/.test(ext) || tipo.startsWith('image/')) return { texto: 'IMG', cor: 'bg-violet-600' }
  if (/^(docx?|odt|rtf)$/.test(ext)) return { texto: 'DOC', cor: 'bg-blue-600' }
  if (/^(xlsx?|ods|csv)$/.test(ext)) return { texto: ext === 'csv' ? 'CSV' : 'XLS', cor: 'bg-green-700' }
  if (/^(zip|rar|7z)$/.test(ext)) return { texto: 'ZIP', cor: 'bg-gray-600' }
  return { texto: ext ? ext.slice(0, 4).toUpperCase() : 'ARQ', cor: 'bg-gray-500' }
}
