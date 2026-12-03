// Conversões entre o que a pessoa digita e o que vai para o banco.

/** Tira acentos e maiúsculas, para buscas. */
export function normalizar(texto: string): string {
  return texto.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim()
}

const soDigitos = (t: string) => t.replace(/\D/g, '')

// ---------------------------------------------------------------- CEP (banco: 8 dígitos)
export function limparCep(texto: string): string {
  return soDigitos(texto).slice(0, 8)
}

export function formatarCep(texto: string): string {
  const d = limparCep(texto)
  return d.length > 5 ? `${d.slice(0, 5)}-${d.slice(5)}` : d
}

// ---------------------------------------------------------------- WhatsApp (banco: +55DDDnúmero)
/**
 * Aceita "(11) 99999-8888", "11999998888", "+55 11 99999-8888", "011 99999-8888".
 * Devolve "+5511999998888", ou null se não for um número brasileiro válido.
 */
export function whatsappParaBanco(texto: string): string | null {
  const t = texto.trim()
  if (t.startsWith('+') && !t.replace(/\s/g, '').startsWith('+55')) return null // outro país
  let d = soDigitos(t)
  if (d.startsWith('0')) d = d.replace(/^0+/, '')
  if ((d.length === 12 || d.length === 13) && d.startsWith('55')) d = d.slice(2)
  if (d.length !== 10 && d.length !== 11) return null
  if (d[0] === '0') return null
  return `+55${d}`
}

/** "+5511999998888" → "(11) 99999-8888". Também formata o que estiver sendo digitado. */
export function formatarWhatsApp(texto: string): string {
  let d = soDigitos(texto)
  if (texto.trim().startsWith('+55') || (d.startsWith('55') && d.length > 11)) d = d.slice(2)
  d = d.slice(0, 11)
  if (d.length <= 2) return d.length ? `(${d}` : ''
  const ddd = d.slice(0, 2)
  const resto = d.slice(2)
  const corte = resto.length > 8 ? 5 : 4
  return resto.length > corte
    ? `(${ddd}) ${resto.slice(0, corte)}-${resto.slice(corte)}`
    : `(${ddd}) ${resto}`
}

// ---------------------------------------------------------------- dinheiro (banco: numeric, em reais)
const formatoReais = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' })

export function formatarReais(valor: number): string {
  // Intl usa espaço não separável depois de "R$"; trocamos por espaço comum
  return formatoReais.format(valor).replace(/ /g, ' ')
}

/** "R$ 1.234,56", "1234,5", "80" → número; texto vazio → null; inválido → NaN. */
export function lerReais(texto: string): number | null {
  const t = texto.replace(/R\$/i, '').replace(/\s/g, '')
  if (!t) return null
  if (!/^-?[\d.]*(,\d{0,2})?$/.test(t) || !/\d/.test(t)) return NaN
  const n = Number(t.replace(/\./g, '').replace(',', '.'))
  return Math.round(n * 100) / 100
}
