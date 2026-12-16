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
 * Devolve "+5511999998888", ou null se não for um número brasileiro válido. Número de outro país começa com "+"
 * e o código do país ("+1 305 555 0100" → "+13055550100").
 */
export function whatsappParaBanco(texto: string): string | null {
  const t = texto.trim()
  // outro país (cliente que mora fora; Thábata 16/12): "+" + código do país + número, 8 a 15 dígitos
  if (t.startsWith('+') && !t.replace(/\s/g, '').startsWith('+55')) {
    const i = soDigitos(t)
    return /^[1-9]\d{7,14}$/.test(i) ? `+${i}` : null
  }
  let d = soDigitos(t)
  if (d.startsWith('0')) d = d.replace(/^0+/, '')
  if ((d.length === 12 || d.length === 13) && d.startsWith('55')) d = d.slice(2)
  if (d.length !== 10 && d.length !== 11) return null
  if (d[0] === '0') return null
  return `+55${d}`
}

/** "+5511999998888" → "(11) 99999-8888". Também formata o que estiver sendo digitado. */
export function formatarWhatsApp(texto: string): string {
  // número de fora do Brasil: fica "+" e os dígitos, como foi digitado
  const t = texto.trim()
  if (t.startsWith('+') && !t.replace(/\s/g, '').startsWith('+55') && t.replace(/\s/g, '').length >= 3) {
    return `+${soDigitos(t).slice(0, 15)}`
  }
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

/**
 * "R$ 1.234,56", "1234,5", "80", "19.38" → número; texto vazio → null; inválido ou negativo → NaN.
 * Com vírgula, a vírgula é o decimal e os pontos são milhar. Sem vírgula, um ponto seguido de
 * 1 ou 2 dígitos no fim é decimal ("19.38"); pontos em grupos de 3 são milhar ("1.234").
 */
export function lerReais(texto: string): number | null {
  const t = texto.replace(/R\$/i, '').replace(/\s/g, '')
  if (!t) return null
  let normal: string
  if (t.includes(',')) {
    if (!/^\d{1,3}(\.\d{3})*,\d{0,2}$|^\d+,\d{0,2}$/.test(t)) return NaN
    normal = t.replace(/\./g, '').replace(',', '.')
  } else if (/^\d+\.\d{1,2}$/.test(t)) {
    normal = t
  } else if (/^\d{1,3}(\.\d{3})+$|^\d+$/.test(t)) {
    normal = t.replace(/\./g, '')
  } else {
    return NaN
  }
  const n = Number(normal)
  return Number.isFinite(n) ? Math.round(n * 100) / 100 : NaN
}
