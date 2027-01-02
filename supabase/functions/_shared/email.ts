// Regras puras da Edge Function "email" (sem Deno nem rede), testadas no Vitest por web/src/lib/email.test.ts.
// O envio sai pelo SMTP da Locaweb (porta 465, TLS direto; o Supabase bloqueia 25 e 587) e a cópia vai para a pasta
// Enviados pelo IMAP (porta 993).

import { htmlParaTexto } from './mime.ts'

export const LIMITE_TEXTO = 50_000
export const LIMITE_HTML = 300_000
export const LIMITE_ASSUNTO = 200

const EMAIL = /^[^@\s<>"]+@[^@\s<>"]+\.[^@\s<>"]+$/

export const emailValido = (e: string) => EMAIL.test(e) && e.length <= 254

export type AnexoEnvio = { nome: string; tipo: string; base64: string }
/** Soma dos anexos de um envio (o pedido inteiro passa pela Edge Function; a Locaweb aceita mais, mas não precisa). */
export const LIMITE_ANEXOS = 7 * 1024 * 1024

/** Um e-mail sendo escrito: para enviar ou guardar em Rascunhos. `rascunho_uid`: rascunho que ele substitui (sai de Rascunhos). */
export type Composicao = {
  para: string[]; cc: string[]; cco: string[]; assunto: string; texto: string
  /** com formatação (o e-mail leva o texto e o HTML: multipart/alternative) */
  html?: string | null
  responde_a?: string | null; anexos?: AnexoEnvio[]; rascunho_uid?: number | null
}

/** "a@b.com, Fulana <c@d.com>; e@f.com" ou lista → endereços em minúsculas, sem repetir; null se algum for inválido. */
export function listaEnderecos(v: unknown): { ok: string[] } | { invalido: string } {
  const partes = (Array.isArray(v) ? v : typeof v === 'string' ? v.split(/[,;\n]/) : [])
    .map((x) => (typeof x === 'string' ? x.trim() : '')).filter(Boolean)
  const ok: string[] = []
  for (const p of partes) {
    const email = (/<([^<>]+)>\s*$/.exec(p)?.[1] ?? p).trim().toLowerCase()
    if (!emailValido(email)) return { invalido: p }
    if (!ok.includes(email)) ok.push(email)
  }
  return { ok }
}

/** Filtro da lista: todas, só não lidas ou só sinalizadas (bandeirinha). */
export type Filtro = 'todas' | 'nao_lidas' | 'sinalizadas'

export type PedidoEmail =
  | { acao: 'testar' }
  | ({ acao: 'enviar' } & Composicao)
  | ({ acao: 'salvar_rascunho' } & Composicao)
  | ({ acao: 'guardar_enviado' } & Composicao)
  | { acao: 'juntar_enviados' }
  | { acao: 'enderecos' }
  | { acao: 'pastas' }
  | { acao: 'criar_pasta'; nome: string }
  | { acao: 'renomear_pasta'; pasta: string; nome: string }
  | { acao: 'apagar_pasta'; pasta: string }
  | { acao: 'listar'; pasta: string; busca?: string | null; antes_de?: number | null; filtro?: Filtro }
  | { acao: 'ler'; pasta: string; uid: number }
  | { acao: 'anexo'; pasta: string; uid: number; indice: number }
  | { acao: 'mover'; pasta: string; uids: number[]; destino: string }
  | { acao: 'apagar'; pasta: string; uids: number[] }
  | { acao: 'marcar'; pasta: string; uids: number[]; marca: 'lida' | 'nao_lida' | 'sinalizada' | 'sem_sinal' }
  | { acao: 'contagens' }

/** Nome de pasta como o servidor devolveu no LIST: texto curto, sem quebra de linha nem caracteres de controle. */
// deno-lint-ignore no-control-regex
const pastaOk = (v: unknown): v is string => typeof v === 'string' && v.length > 0 && v.length <= 200 && !/[\x00-\x1f\x7f]/.test(v)

export function validarPedidoEmail(corpo: unknown): { pedido: PedidoEmail } | { erro: string } {
  const c = (corpo ?? {}) as Record<string, unknown>
  const texto = (v: unknown) => (typeof v === 'string' ? v.trim() : '')
  const inteiro = (v: unknown) => (typeof v === 'number' && Number.isInteger(v) && v > 0 ? v : null)
  const pasta = c.pasta === undefined || c.pasta === null ? 'INBOX' : c.pasta
  const precisaPasta = ['listar', 'ler', 'anexo', 'mover', 'apagar', 'marcar', 'renomear_pasta', 'apagar_pasta'].includes(String(c.acao))
  if (precisaPasta && !pastaOk(pasta)) return { erro: 'Pasta inválida.' }
  const uids = Array.isArray(c.uids) && c.uids.length > 0 && c.uids.length <= 200 && c.uids.every((u) => inteiro(u))
    ? (c.uids as number[]) : null

  switch (c.acao) {
    case 'testar':
    case 'pastas':
    case 'juntar_enviados':
      return { pedido: { acao: c.acao } }
    case 'criar_pasta':
    case 'renomear_pasta': {
      const nome = texto(c.nome)
      if (!nome || nome.length > 60 || /[\\/."*%\x00-\x1f]/.test(nome)) return { erro: 'Nome de pasta inválido (sem / \\ . " * %).' }
      if (c.acao === 'renomear_pasta') {
        if (pasta === 'INBOX') return { erro: 'A caixa de entrada não pode ser renomeada.' }
        return { pedido: { acao: 'renomear_pasta', pasta: pasta as string, nome } }
      }
      return { pedido: { acao: 'criar_pasta', nome } }
    }
    case 'apagar_pasta':
      if (pasta === 'INBOX') return { erro: 'A caixa de entrada não pode ser apagada.' }
      return { pedido: { acao: 'apagar_pasta', pasta: pasta as string } }
    case 'listar': {
      const busca = texto(c.busca).replace(/[\r\n]+/g, ' ').slice(0, 100) || null
      const filtro: Filtro = c.filtro === 'nao_lidas' || c.filtro === 'sinalizadas' ? c.filtro : 'todas'
      return { pedido: { acao: 'listar', pasta: pasta as string, busca, antes_de: inteiro(c.antes_de), filtro } }
    }
    case 'ler': {
      const uid = inteiro(c.uid)
      if (!uid) return { erro: 'Mensagem inválida.' }
      return { pedido: { acao: 'ler', pasta: pasta as string, uid } }
    }
    case 'anexo': {
      const uid = inteiro(c.uid)
      const indice = typeof c.indice === 'number' && Number.isInteger(c.indice) && c.indice >= 0 ? c.indice : null
      if (!uid || indice === null) return { erro: 'Anexo inválido.' }
      return { pedido: { acao: 'anexo', pasta: pasta as string, uid, indice } }
    }
    case 'mover':
      if (!uids) return { erro: 'Escolha as mensagens.' }
      if (!pastaOk(c.destino) || c.destino === pasta) return { erro: 'Escolha a pasta de destino.' }
      return { pedido: { acao: 'mover', pasta: pasta as string, uids, destino: c.destino } }
    case 'marcar':
      if (!uids) return { erro: 'Escolha as mensagens.' }
      if (!['lida', 'nao_lida', 'sinalizada', 'sem_sinal'].includes(String(c.marca))) return { erro: 'Marca inválida.' }
      return { pedido: { acao: 'marcar', pasta: pasta as string, uids, marca: c.marca as 'lida' } }
    case 'contagens':
      return { pedido: { acao: 'contagens' } }
    case 'apagar':
      if (!uids) return { erro: 'Escolha as mensagens.' }
      return { pedido: { acao: 'apagar', pasta: pasta as string, uids } }
    case 'enderecos':
      return { pedido: { acao: 'enderecos' } }
    case 'enviar':
    case 'salvar_rascunho':
    case 'guardar_enviado': {
      const rascunho = c.acao === 'salvar_rascunho'
      const listas: Record<'para' | 'cc' | 'cco', string[]> = { para: [], cc: [], cco: [] }
      for (const k of ['para', 'cc', 'cco'] as const) {
        const l = listaEnderecos(c[k])
        if ('invalido' in l) return { erro: `E-mail inválido: ${l.invalido}` }
        listas[k] = l.ok
      }
      const total = listas.para.length + listas.cc.length + listas.cco.length
      if (!rascunho && listas.para.length === 0) return { erro: 'Informe para quem vai o e-mail.' }
      if (total > 50) return { erro: 'No máximo 50 destinatários.' }
      const assunto = texto(c.assunto).replace(/[\r\n]+/g, ' ')
      if (!rascunho && !assunto) return { erro: 'Informe o assunto.' }
      if (assunto.length > LIMITE_ASSUNTO) return { erro: 'Assunto longo demais.' }
      const html = typeof c.html === 'string' && c.html.trim() ? c.html : null
      if (html && html.length > LIMITE_HTML) return { erro: 'Texto longo demais.' }
      const corpoTexto = typeof c.texto === 'string' && c.texto.trim() ? c.texto : html ? htmlParaTexto(html) : ''
      if (!rascunho && !corpoTexto.trim()) return { erro: 'O e-mail está vazio.' }
      if (corpoTexto.length > LIMITE_TEXTO) return { erro: 'Texto longo demais.' }
      const responde = texto(c.responde_a)
      // Message-ID de quem respondemos: só o formato <algo@algo>, para não abrir brecha de cabeçalho
      const respondeA = /^<[^<>\s]+@[^<>\s]+>$/.test(responde) ? responde : null
      const anexos: AnexoEnvio[] = []
      if (c.anexos !== undefined && c.anexos !== null) {
        if (!Array.isArray(c.anexos) || c.anexos.length > 10) return { erro: 'No máximo 10 anexos.' }
        let tamanho = 0
        for (const a of c.anexos as Record<string, unknown>[]) {
          // deno-lint-ignore no-control-regex
          const nome = texto(a?.nome).replace(/[\x00-\x1f"\\]/g, '').slice(0, 150)
          const tipo = /^[\w.+-]+\/[\w.+-]+$/.test(texto(a?.tipo)) ? texto(a?.tipo) : 'application/octet-stream'
          const b64 = typeof a?.base64 === 'string' ? a.base64.replace(/\s/g, '') : ''
          if (!nome || !b64 || !/^[A-Za-z0-9+/]*={0,2}$/.test(b64)) return { erro: 'Anexo inválido.' }
          tamanho += Math.floor(b64.length * 3 / 4)
          anexos.push({ nome, tipo, base64: b64 })
        }
        if (tamanho > LIMITE_ANEXOS) return { erro: 'Anexos grandes demais (até 7 MB no total).' }
      }
      return { pedido: {
        acao: c.acao, ...listas, assunto, texto: corpoTexto, ...(html ? { html } : {}), responde_a: respondeA, rascunho_uid: inteiro(c.rascunho_uid),
        ...(anexos.length ? { anexos } : {}),
      } }
    }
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
  de: string; nomeDe: string; para: string | string[]; cc?: string[]; assunto: string; texto: string
  /** com formatação: vai junto com o texto (multipart/alternative) */
  html?: string | null
  data: Date; messageId: string; respondeA?: string | null; anexos?: AnexoEnvio[]
  /** só no rascunho guardado: Cco fica no cabeçalho para continuar depois (no envio nunca vai) */
  ccoRascunho?: string[]
}

const DIAS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
const MESES = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
const dd = (n: number) => String(n).padStart(2, '0')
/** Data no formato do e-mail, em UTC: "Mon, 14 Dec 2026 17:05:06 +0000" */
export const dataEmail = (d: Date) =>
  `${DIAS[d.getUTCDay()]}, ${dd(d.getUTCDate())} ${MESES[d.getUTCMonth()]} ${d.getUTCFullYear()} ` +
  `${dd(d.getUTCHours())}:${dd(d.getUTCMinutes())}:${dd(d.getUTCSeconds())} +0000`

/** HTML do editor numa página simples, sem scripts, com a fonte padrão. */
export function paginaEmail(html: string): string {
  const limpo = html.replace(/<(script|style|iframe|object|embed)[\s\S]*?<\/\1>/gi, '').replace(/\son\w+\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, '')
  return '<!DOCTYPE html><html><head><meta charset="utf-8"></head><body>' +
    `<div style="font-family: Arial, Helvetica, sans-serif; font-size: 14px; line-height: 1.4">${limpo}</div></body></html>`
}

/** Mensagem pronta (texto UTF-8 em base64, linhas com CRLF); com anexos vira multipart/mixed. */
export function montarMensagem(m: Mensagem): string {
  const nome = cabecalhoCodificado(m.nomeDe.replace(/["\r\n]/g, ''))
  const linhas = [
    `From: "${nome}" <${m.de}>`,
    ...([m.para].flat().length ? [`To: ${[m.para].flat().map((e) => `<${e}>`).join(', ')}`] : []),
    ...(m.cc?.length ? [`Cc: ${m.cc.map((e) => `<${e}>`).join(', ')}`] : []),
    ...(m.ccoRascunho?.length ? [`Bcc: ${m.ccoRascunho.map((e) => `<${e}>`).join(', ')}`] : []),
    `Subject: ${cabecalhoCodificado(m.assunto)}`,
    `Date: ${dataEmail(m.data)}`,
    `Message-ID: ${m.messageId}`,
    ...(m.respondeA ? [`In-Reply-To: ${m.respondeA}`, `References: ${m.respondeA}`] : []),
    'MIME-Version: 1.0',
  ]
  const fronteira = `----=_PetMovel_${m.messageId.replace(/[^A-Za-z0-9]/g, '').slice(0, 30)}`
  const parte = (tipo: string, conteudo: string) => [`Content-Type: ${tipo}; charset=UTF-8`, 'Content-Transfer-Encoding: base64', '',
    quebrar76(base64Utf8(conteudo.replace(/\r?\n/g, '\r\n')))].join('\r\n')
  const simples = parte('text/plain', m.texto)
  // com formatação: texto e HTML lado a lado (multipart/alternative); quem não lê HTML vê o texto
  const texto = m.html
    ? `Content-Type: multipart/alternative; boundary="${fronteira}_alt"\r\n\r\n` +
      `--${fronteira}_alt\r\n${simples}\r\n--${fronteira}_alt\r\n${parte('text/html', paginaEmail(m.html))}\r\n--${fronteira}_alt--\r\n`
    : simples
  if (!m.anexos?.length) return `${linhas.join('\r\n')}\r\n${texto}`
  const partes = [texto, ...m.anexos.map((a) => {
    const n = cabecalhoCodificado(a.nome)
    return [`Content-Type: ${a.tipo}; name="${n}"`, 'Content-Transfer-Encoding: base64',
      `Content-Disposition: attachment; filename="${n}"`, '', quebrar76(a.base64)].join('\r\n')
  })]
  return `${linhas.join('\r\n')}\r\nContent-Type: multipart/mixed; boundary="${fronteira}"\r\n\r\n` +
    partes.map((p) => `--${fronteira}\r\n${p}`).join('\r\n') + `\r\n--${fronteira}--\r\n`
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
  if (/Já existe uma pasta|^Pasta: /.test(msg)) return msg.replace(/^Pasta: /, '')
  if (/^IMAP/.test(msg)) return 'A caixa de e-mail não respondeu como esperado. Tente de novo.'
  if (/55\d/.test(msg)) return 'A Locaweb recusou o destinatário. Confira o e-mail.'
  if (/timed out|timeout|connect|refused|os error/i.test(msg)) return 'Não deu para falar com o servidor da Locaweb agora. Tente de novo em alguns minutos.'
  return 'Não deu certo com o e-mail. Tente de novo.'
}

// ---------------------------------------------------------------- pastas

/** Nome de pasta IMAP (UTF-7 modificado, RFC 3501) → texto. "Itens Exclu&AO0-dos" → "Itens Excluídos" */
export function utf7Decodificar(s: string): string {
  return s.replace(/&([^-]*)-/g, (_, b: string) => {
    if (b === '') return '&'
    const bin = atob(b.replace(/,/g, '/') + '==='.slice((b.length + 3) % 4))
    let out = ''
    for (let i = 0; i + 1 < bin.length; i += 2) out += String.fromCharCode((bin.charCodeAt(i) << 8) | bin.charCodeAt(i + 1))
    return out
  })
}

/** Texto → nome de pasta IMAP (UTF-7 modificado). */
export function utf7Codificar(s: string): string {
  let out = ''
  let fora = ''
  const fechar = () => {
    if (!fora) return
    let bin = ''
    for (const ch of fora) {
      const c = ch.charCodeAt(0)
      bin += String.fromCharCode(c >> 8, c & 0xff)
    }
    out += `&${btoa(bin).replace(/=+$/, '').replace(/\//g, ',')}-`
    fora = ''
  }
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i)
    if (c >= 0x20 && c <= 0x7e) { fechar(); out += s[i] === '&' ? '&-' : s[i] }
    else fora += s[i]
  }
  fechar()
  return out
}

export type Especial = 'entrada' | 'enviados' | 'lixeira' | 'rascunhos' | 'spam' | null
export type Pasta = { nome: string; rotulo: string; especial: Especial; selecionavel: boolean }

/** Nome de pasta para mostrar: primeira letra de cada nível em maiúscula ("clientes/vip" → "Clientes/Vip"). */
export const nomeDePasta = (s: string) => s.split(/([./])/).map((t) => t.charAt(0).toLocaleUpperCase('pt-BR') + t.slice(1)).join('')

const NOMES_ESPECIAIS: [Especial, RegExp][] = [
  ['enviados', /^(sent|sent items|sent messages|sent mail|enviados|enviadas|itens enviados|mensagens enviadas)$/i],
  ['lixeira', /^(trash|lixeira|deleted|deleted items|deleted messages|itens exclu[ií]dos)$/i],
  ['rascunhos', /^(drafts?|rascunhos?)$/i],
  ['spam', /^(spam|junk|lixo eletr[oô]nico|junk e-?mail)$/i],
]

/** Resposta do `LIST "" "*"` → pastas, com o separador e o papel de cada uma (marcador do servidor ou nome comum). */
export function lerPastas(list: string): { pastas: Pasta[]; separador: string } {
  const pastas: Pasta[] = []
  const marcadas = new Set<string>()
  let separador = '.'
  for (const linha of list.split('\r\n')) {
    const m = /^\* LIST \(([^)]*)\) (?:"((?:[^"\\]|\\.)*)"|NIL) (?:"((?:[^"\\]|\\.)*)"|(\S+))$/i.exec(linha)
    if (!m) continue
    if (m[2]) separador = m[2].replace(/\\(.)/g, '$1')
    const nome = (m[3] ?? m[4]).replace(/\\(.)/g, '$1')
    const marcas = m[1]
    const decodificado = utf7Decodificar(nome)
    const curto = decodificado.replace(/^INBOX[./]/i, '')
    let especial: Especial = /^INBOX$/i.test(nome) ? 'entrada'
      : /\\Sent\b/i.test(marcas) ? 'enviados' : /\\Trash\b/i.test(marcas) ? 'lixeira'
      : /\\Drafts\b/i.test(marcas) ? 'rascunhos' : /\\Junk\b/i.test(marcas) ? 'spam' : null
    const peloMarcador = !!especial
    if (!especial) especial = NOMES_ESPECIAIS.find(([, re]) => re.test(curto))?.[0] ?? null
    const rotulo = especial === 'entrada' ? 'Caixa de entrada' : especial === 'enviados' ? 'Enviados'
      : especial === 'lixeira' ? 'Lixeira' : especial === 'rascunhos' ? 'Rascunhos' : especial === 'spam' ? 'Spam' : nomeDePasta(curto)
    pastas.push({ nome, rotulo, especial, selecionavel: !/\\Noselect\b/i.test(marcas) })
    if (peloMarcador) marcadas.add(nome)
  }
  // um papel especial só uma vez: vale a pasta que o servidor marcou (\Sent etc.); sem marca, a primeira achada.
  // As outras ficam pelo próprio nome.
  const vistos = new Set<Especial>()
  const porMarca = [...pastas].sort((a, b) => Number(marcadas.has(b.nome)) - Number(marcadas.has(a.nome)))
  for (const p of porMarca) {
    if (!p.especial) continue
    if (vistos.has(p.especial)) { p.especial = null; p.rotulo = nomeDePasta(utf7Decodificar(p.nome).replace(/^INBOX[./]/i, '')) } else vistos.add(p.especial)
  }
  const ordem: Especial[] = ['entrada', 'enviados', 'rascunhos', 'spam', 'lixeira']
  pastas.sort((a, b) => {
    const ia = a.especial ? ordem.indexOf(a.especial) : 99
    const ib = b.especial ? ordem.indexOf(b.especial) : 99
    return ia - ib || a.rotulo.localeCompare(b.rotulo, 'pt-BR')
  })
  return { pastas, separador }
}

/** Papel que o nome sugere (ex.: "enviadas" → enviados), para não criar uma segunda pasta de enviados. */
export const papelPeloNome = (nome: string): Especial => NOMES_ESPECIAIS.find(([, re]) => re.test(nome.trim()))?.[0] ?? null

/**
 * Pastas do usuário que repetem a de enviados pelo nome (ex.: "enviadas" ao lado da Sent da Locaweb), sem pastas dentro.
 * O app junta as mensagens delas na pasta de enviados de verdade e apaga a repetida (Tata 19/12).
 */
export function enviadosRepetidas(list: string): { destino: string; repetidas: string[] } | null {
  const { pastas, separador } = lerPastas(list)
  const destino = pastas.find((p) => p.especial === 'enviados')?.nome
  if (!destino) return null
  const repetidas = pastas.filter((p) => !p.especial && p.selecionavel && p.nome !== destino
    && papelPeloNome(utf7Decodificar(p.nome).replace(/^INBOX[./]/i, '')) === 'enviados'
    && !pastas.some((x) => x.nome.startsWith(`${p.nome}${separador}`))).map((p) => p.nome)
  return repetidas.length ? { destino, repetidas } : null
}

/** Nome da pasta de enviados na resposta do LIST do IMAP (marcador \Sent ou nomes comuns). */
export function pastaEnviados(list: string): string | null {
  return lerPastas(list).pastas.find((p) => p.especial === 'enviados')?.nome ?? null
}

/** Nome de pasta entre aspas para comandos IMAP. */
export const aspasImap = (s: string) => `"${s.replace(/(["\\])/g, '\\$1')}"`
