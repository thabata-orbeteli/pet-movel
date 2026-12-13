// Valor por extenso em reais e centavos (U34, recibo de distribuição de lucros).
// Ex.: 18373.42 → "dezoito mil trezentos e setenta e três reais e quarenta e dois centavos".

const UNIDADES = ['', 'um', 'dois', 'três', 'quatro', 'cinco', 'seis', 'sete', 'oito', 'nove', 'dez', 'onze', 'doze',
  'treze', 'quatorze', 'quinze', 'dezesseis', 'dezessete', 'dezoito', 'dezenove']
const DEZENAS = ['', '', 'vinte', 'trinta', 'quarenta', 'cinquenta', 'sessenta', 'setenta', 'oitenta', 'noventa']
const CENTENAS = ['', 'cento', 'duzentos', 'trezentos', 'quatrocentos', 'quinhentos', 'seiscentos', 'setecentos',
  'oitocentos', 'novecentos']

/** 1 a 999 por extenso. */
function ate999(n: number): string {
  if (n === 100) return 'cem'
  const c = Math.floor(n / 100)
  const r = n % 100
  const partes: string[] = []
  if (c) partes.push(CENTENAS[c])
  if (r) partes.push(r < 20 ? UNIDADES[r] : [DEZENAS[Math.floor(r / 10)], UNIDADES[r % 10]].filter(Boolean).join(' e '))
  return partes.join(' e ')
}

const ESCALAS: [string, string][] = [['', ''], ['mil', 'mil'], ['milhão', 'milhões'], ['bilhão', 'bilhões']]

/** Inteiro (0 a 999.999.999.999) por extenso. */
export function inteiroPorExtenso(n: number): string {
  if (!Number.isInteger(n) || n < 0 || n >= 1e12) throw new Error('Número fora do limite')
  if (n === 0) return 'zero'
  const grupos: number[] = []
  for (let x = n; x > 0; x = Math.floor(x / 1000)) grupos.push(x % 1000)
  const partes: { texto: string; valor: number }[] = []
  grupos.forEach((g, i) => {
    if (!g) return
    const texto = i === 1 && g === 1 ? 'mil' : i === 0 ? ate999(g) : `${ate999(g)} ${g === 1 ? ESCALAS[i][0] : ESCALAS[i][1]}`
    partes.unshift({ texto, valor: g })
  })
  // "e" antes do último grupo quando ele é menor que 100 ou centena redonda (mil e cem, dois mil e trinta)
  return partes.map((p, i) => {
    if (i === 0) return p.texto
    const ultimo = i === partes.length - 1
    return (ultimo && (p.valor < 100 || p.valor % 100 === 0) ? ' e ' : ' ') + p.texto
  }).join('')
}

/** Valor em reais por extenso: "um real", "mil reais", "um milhão de reais", "cinquenta centavos". */
export function reaisPorExtenso(valor: number): string {
  if (!Number.isFinite(valor) || valor < 0) throw new Error('Valor inválido')
  const centavosTotal = Math.round(valor * 100)
  const reais = Math.floor(centavosTotal / 100)
  const centavos = centavosTotal % 100
  const partes: string[] = []
  if (reais) {
    const t = inteiroPorExtenso(reais)
    const de = reais % 1_000_000 === 0 && reais >= 1_000_000 ? ' de' : ''
    partes.push(`${t}${de} ${reais === 1 ? 'real' : 'reais'}`)
  }
  if (centavos) partes.push(`${inteiroPorExtenso(centavos)} ${centavos === 1 ? 'centavo' : 'centavos'}`)
  return partes.length ? partes.join(' e ') : 'zero reais'
}
