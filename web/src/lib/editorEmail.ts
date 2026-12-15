// Escrever com formatação: o editor guarda HTML; daqui saem o HTML limpo e o texto simples.

const ESCAPE: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }

/** Texto simples (respostas, assinatura, rascunho sem HTML) → HTML do editor. */
export const textoParaHtml = (texto: string) => texto.replace(/[&<>"]/g, (c) => ESCAPE[c]).replace(/\r?\n/g, '<br>')

const ENTIDADES: Record<string, string> = { nbsp: ' ', amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" }

/** HTML do editor → texto simples (a parte "texto" do e-mail, para quem não lê HTML). */
export function htmlParaTextoSimples(html: string): string {
  let n = 0
  return html
    .replace(/<(script|style)[\s\S]*?<\/\1>/gi, '')
    .replace(/<br\s*\/?>/gi, '\n')
    // uma passada só, para a numeração seguir a ordem das listas
    .replace(/<(ol|ul|li)\b[^>]*>/gi, (_, t: string) => {
      const tag = t.toLowerCase()
      if (tag === 'li') return n ? `${n++}. ` : '• '
      n = tag === 'ol' ? 1 : 0
      return '\n'
    })
    .replace(/<\/(p|div|li|ol|ul|blockquote|h\d)>/gi, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&(#\d+|#x[0-9a-f]+|[a-z]+);/gi, (x, e: string) =>
      e[0] === '#' ? String.fromCodePoint(e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : Number(e.slice(1)))
        : ENTIDADES[e.toLowerCase()] ?? x)
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
}

const TAGS = new Set(['B', 'STRONG', 'I', 'EM', 'U', 'BR', 'DIV', 'P', 'SPAN', 'FONT', 'UL', 'OL', 'LI', 'A', 'BLOCKQUOTE'])
const COR = /^(#[0-9a-f]{3,8}|rgb\(\s*\d{1,3}\s*,\s*\d{1,3}\s*,\s*\d{1,3}\s*\)|[a-z]{3,20})$/i

/**
 * Só a formatação do editor (negrito, itálico, sublinhado, listas, cor, links):
 * tira scripts, eventos, imagens e estilos de fora. Usado ao abrir um rascunho.
 */
export function limparHtml(html: string): string {
  const corpo = /<body[^>]*>([\s\S]*)<\/body>/i.exec(html)?.[1] ?? html
  const doc = new DOMParser().parseFromString(`<div>${corpo}</div>`, 'text/html')
  const raiz = doc.body.firstElementChild
  if (!raiz) return ''
  const limpar = (el: Element) => {
    for (const filho of [...el.children]) {
      if (!TAGS.has(filho.tagName)) {
        if (/^(SCRIPT|STYLE|HEAD|TITLE|META|LINK|IFRAME|OBJECT|EMBED|IMG|SVG|FORM|INPUT|BUTTON|SELECT|TEXTAREA)$/.test(filho.tagName)) { filho.remove(); continue }
        limpar(filho)
        filho.replaceWith(...filho.childNodes)
        continue
      }
      const cor = (filho as HTMLElement).style?.color || filho.getAttribute('color') || ''
      const href = filho.getAttribute('href') ?? ''
      for (const a of [...filho.attributes]) filho.removeAttribute(a.name)
      if (cor && COR.test(cor.trim())) {
        if (filho.tagName === 'FONT') filho.setAttribute('color', cor.trim())
        else filho.setAttribute('style', `color: ${cor.trim()}`)
      }
      if (filho.tagName === 'A' && /^(https?:|mailto:)/i.test(href.trim())) filho.setAttribute('href', href.trim())
      limpar(filho)
    }
  }
  limpar(raiz)
  return raiz.innerHTML
}

/** Mensagem sem nada escrito (só tags e espaços)? */
export const htmlVazio = (html: string) => htmlParaTextoSimples(html) === ''
