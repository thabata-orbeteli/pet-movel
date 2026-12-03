/**
 * Pix copia e cola (BR Code estático, padrão EMV QRCPS do Banco Central), sem integração com banco (T51).
 * Campos: 00 formato, 26 conta (GUI br.gov.bcb.pix + chave), 52 categoria, 53 moeda (986 = real), 54 valor,
 * 58 país, 59 nome do recebedor (até 25), 60 cidade (até 15), 62/05 identificador (até 25, só letras e
 * números; sem identificador = "***"), 63 CRC16-CCITT (polinômio 0x1021, início 0xFFFF).
 */

export type DadosPix = {
  /** chave Pix (CNPJ só com números, e-mail, telefone +55… ou chave aleatória) */
  chave: string
  nome: string
  cidade: string
  /** em reais; nulo ou zero = sem valor (quem paga digita); menos de 1 centavo é recusado */
  valor?: number | null
  identificador?: string | null
}

function campo(id: string, valor: string): string {
  // só ASCII visível: assim tamanho em caracteres = tamanho em bytes (o CRC conta bytes)
  if (!/^[\x20-\x7E]*$/.test(valor)) throw new Error(`Campo ${id} do Pix com caractere inválido`)
  if (valor.length > 99) throw new Error(`Campo ${id} do Pix longo demais`)
  return `${id}${String(valor.length).padStart(2, '0')}${valor}`
}

const semAcento = (t: string) => t.normalize('NFD').replace(/[̀-ͯ]/g, '')

/** Sem acento, só letras, números e espaço (pontuação vira espaço; alguns bancos recusam); corta no limite. */
export function limparTexto(texto: string, limite: number): string {
  return semAcento(texto).replace(/\s+/g, ' ').replace(/[^A-Za-z0-9 ]/g, ' ').replace(/ +/g, ' ')
    .trim().slice(0, limite).trim()
}

/** Identificador: só letras e números, até 25; vazio = "***". */
export function limparIdentificador(id: string | null | undefined): string {
  const limpo = semAcento(id ?? '').replace(/[^A-Za-z0-9]/g, '').slice(0, 25)
  return limpo || '***'
}

function dvOk(numeros: string, pesos: number[][]): boolean {
  const d = numeros.split('').map(Number)
  return pesos.every((p) => {
    const n = p.length
    const soma = p.reduce((s, peso, i) => s + peso * d[i], 0)
    const r = soma % 11
    return d[n] === (r < 2 ? 0 : 11 - r)
  })
}
const PESOS_CNPJ = [[5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2], [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2]]
const PESOS_CPF = [[10, 9, 8, 7, 6, 5, 4, 3, 2], [11, 10, 9, 8, 7, 6, 5, 4, 3, 2]]

/**
 * Chave no formato que o Pix espera, conferida por tipo; erro em português se não servir.
 * CNPJ/CPF (com ou sem pontuação, dígitos verificadores conferidos), telefone +55DDDnúmero,
 * e-mail (minúsculo, até 77) ou chave aleatória (UUID minúsculo).
 */
export function limparChave(chave: string): string {
  const c = chave.trim()
  if (!c) throw new Error('Falta a chave Pix')
  if (/^[\d.\-/ ]+$/.test(c)) {
    const n = c.replace(/\D/g, '')
    if (n.length === 14 && !/^(\d)\1+$/.test(n) && dvOk(n, PESOS_CNPJ)) return n
    if (n.length === 11 && !/^(\d)\1+$/.test(n) && dvOk(n, PESOS_CPF)) return n
    throw new Error('Chave Pix inválida: confira o CNPJ (ou o CPF); telefone vai com +55')
  }
  if (/^\+55\d{10,11}$/.test(c.replace(/[\s()-]/g, ''))) return c.replace(/[\s()-]/g, '')
  if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(c)) {
    const e = c.toLowerCase()
    if (e.length > 77 || !/^[\x21-\x7E]+$/.test(e)) throw new Error('Chave Pix inválida: e-mail com acento ou longo demais')
    return e
  }
  if (/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(c)) return c.toLowerCase()
  throw new Error('Chave Pix inválida')
}

export function crc16(texto: string): string {
  let crc = 0xffff
  for (const ch of new TextEncoder().encode(texto)) {
    crc ^= ch << 8
    for (let i = 0; i < 8; i++) crc = crc & 0x8000 ? ((crc << 1) ^ 0x1021) & 0xffff : (crc << 1) & 0xffff
  }
  return crc.toString(16).toUpperCase().padStart(4, '0')
}

export function pixCopiaECola(d: DadosPix): string {
  const chave = limparChave(d.chave)
  const nome = limparTexto(d.nome, 25)
  const cidade = limparTexto(d.cidade, 15)
  if (!nome || !cidade) throw new Error('Faltam o nome e a cidade do recebedor do Pix')
  if (d.valor != null && (typeof d.valor !== 'number' || !Number.isFinite(d.valor) || d.valor < 0)) {
    throw new Error('Valor do Pix inválido')
  }
  const valor = d.valor == null ? 0 : Math.round((d.valor + Number.EPSILON) * 100) / 100
  // pedido um valor que arredonda para zero: não vira Pix "sem valor" (quem paga digitaria qualquer quantia)
  if (d.valor != null && d.valor > 0 && valor < 0.01) throw new Error('Valor do Pix menor que 1 centavo')
  const valorTexto = valor.toFixed(2)
  if (valorTexto.length > 13) throw new Error('Valor do Pix alto demais')
  const corpo =
    campo('00', '01') +
    campo('26', campo('00', 'br.gov.bcb.pix') + campo('01', chave)) +
    campo('52', '0000') +
    campo('53', '986') +
    (valor > 0 ? campo('54', valorTexto) : '') +
    campo('58', 'BR') +
    campo('59', nome) +
    campo('60', cidade) +
    campo('62', campo('05', limparIdentificador(d.identificador))) +
    '6304'
  return corpo + crc16(corpo)
}
