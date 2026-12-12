import { whatsappParaBanco } from './formatos'
import { tabelaVigente } from './precos'

export type Funcao = 'banhista' | 'tosador' | 'motorista'
export type FormaPagamento = 'diaria' | 'hora'

export const FUNCOES: { valor: Funcao; rotulo: string }[] = [
  { valor: 'banhista', rotulo: 'Banhista' },
  { valor: 'tosador', rotulo: 'Tosador' },
  { valor: 'motorista', rotulo: 'Motorista' },
]
export const FORMAS_PAGAMENTO: { valor: FormaPagamento; rotulo: string }[] = [
  { valor: 'diaria', rotulo: 'Diária' },
  { valor: 'hora', rotulo: 'Por hora' },
]
export const rotuloFuncao = (f: Funcao) => FUNCOES.find((x) => x.valor === f)?.rotulo ?? f
export const rotuloForma = (f: FormaPagamento) => FORMAS_PAGAMENTO.find((x) => x.valor === f)?.rotulo ?? f

/** Valor vigente numa data (AAAA-MM-DD): o de início mais recente até a data. */
export function valorVigente<T extends { vigencia_inicio: string }>(historico: T[], data: string): T | null {
  return tabelaVigente(historico, data)
}

/** Valor de uma comissão para a pessoa: o próprio, ou o padrão do tipo quando não há. */
export function valorComissao(proprio: number | null | undefined, padrao: number): number {
  return proprio == null ? padrao : proprio
}

/** Hoje como AAAA-MM-DD, no horário local. */
export function hojeISO(agora = new Date()): string {
  return dataISO(agora.getFullYear(), agora.getMonth() + 1, agora.getDate())
}

export function dataISO(ano: number, mes: number, dia: number): string {
  return `${ano}-${String(mes).padStart(2, '0')}-${String(dia).padStart(2, '0')}`
}

/** Mês seguinte (+1) ou anterior (-1). `mes` de 1 a 12. */
export function mudarMes(ano: number, mes: number, delta: number): { ano: number; mes: number } {
  const total = ano * 12 + (mes - 1) + delta
  return { ano: Math.floor(total / 12), mes: (total % 12) + 1 }
}

/** Semanas (segunda a domingo) do mês; dias de fora do mês vêm como null. Dias em AAAA-MM-DD. */
export function diasDoMes(ano: number, mes: number): (string | null)[][] {
  const total = new Date(ano, mes, 0).getDate()
  const primeiro = (new Date(ano, mes - 1, 1).getDay() + 6) % 7 // segunda = 0
  const celulas: (string | null)[] = Array(primeiro).fill(null)
  for (let d = 1; d <= total; d++) celulas.push(dataISO(ano, mes, d))
  while (celulas.length % 7) celulas.push(null)
  const semanas: (string | null)[][] = []
  for (let i = 0; i < celulas.length; i += 7) semanas.push(celulas.slice(i, i + 7))
  return semanas
}

/** Sem marcação → vem → não vem → sem marcação. */
export function proximaMarcacao(atual: boolean | null): boolean | null {
  return atual === null ? true : atual ? false : null
}

export function validarPrestador(p: {
  nome: string
  funcao: Funcao | null
  forma_pagamento: FormaPagamento | null
  whatsapp: string
  cnpj?: string | null
}): string[] {
  const erros: string[] = []
  if (!p.nome.trim()) erros.push('Informe o nome do prestador.')
  if (!p.funcao) erros.push('Escolha a função.')
  if (!p.forma_pagamento) erros.push('Escolha a forma de pagamento.')
  if (p.whatsapp.trim() && whatsappParaBanco(p.whatsapp) === null) erros.push('O WhatsApp está incompleto ou inválido.')
  if (p.cnpj?.trim() && !cnpjValido(p.cnpj)) erros.push('CNPJ inválido: confira os números.')
  return erros
}

/** CNPJ com os dígitos verificadores conferidos (com ou sem pontuação). */
export function cnpjValido(texto: string): boolean {
  const n = texto.replace(/\D/g, '')
  if (n.length !== 14 || /^(\d)\1{13}$/.test(n)) return false
  const dv = (ate: number) => {
    const pesos = ate === 12 ? [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2] : [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2]
    const r = pesos.reduce((s, w, i) => s + Number(n[i]) * w, 0) % 11
    return r < 2 ? 0 : 11 - r
  }
  return dv(12) === Number(n[12]) && dv(13) === Number(n[13])
}
