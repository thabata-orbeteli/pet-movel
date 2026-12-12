/** Sócios (U33): CPF do sócio e texto da tela. */

/** CPF com os dígitos verificadores conferidos. Recebe com ou sem pontuação. */
export function cpfValido(texto: string): boolean {
  const n = texto.replace(/\D/g, '')
  if (n.length !== 11 || /^(\d)\1{10}$/.test(n)) return false
  const dv = (ate: number) => {
    let s = 0
    for (let i = 0; i < ate; i++) s += Number(n[i]) * (ate + 1 - i)
    return ((s * 10) % 11) % 10
  }
  return dv(9) === Number(n[9]) && dv(10) === Number(n[10])
}

/** "12345678909" → "123.456.789-09"; outro tamanho volta como veio. */
export function formatarCpf(texto: string | null): string {
  const n = (texto ?? '').replace(/\D/g, '')
  return n.length === 11 ? `${n.slice(0, 3)}.${n.slice(3, 6)}.${n.slice(6, 9)}-${n.slice(9)}` : texto ?? ''
}

/** CPF para gravar: só dígitos, vazio = nulo; inválido dá erro. */
export function cpfParaGravar(texto: string): string | null {
  const n = texto.replace(/\D/g, '')
  if (!n) return null
  if (!cpfValido(n)) throw new Error('CPF inválido: confira os números')
  return n
}
