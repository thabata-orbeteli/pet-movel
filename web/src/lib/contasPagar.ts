// Contas a pagar (U23): formas de pagamento, grupos da tela e conferências do cadastro.

export type FormaPagamento = 'pix' | 'boleto' | 'cartao' | 'debito' | 'dinheiro'
export const FORMAS: { valor: FormaPagamento; rotulo: string }[] = [
  { valor: 'pix', rotulo: 'Pix' },
  { valor: 'boleto', rotulo: 'Boleto' },
  { valor: 'cartao', rotulo: 'Cartão' },
  { valor: 'debito', rotulo: 'Débito' },
  { valor: 'dinheiro', rotulo: 'Dinheiro' },
]
export const rotuloForma = (f: string | null) => FORMAS.find((x) => x.valor === f)?.rotulo ?? ''

/** Soma dias a uma data AAAA-MM-DD */
export function somarDias(data: string, n: number): string {
  const d = new Date(`${data}T12:00:00Z`)
  d.setUTCDate(d.getUTCDate() + n)
  return d.toISOString().slice(0, 10)
}

export type ContaAPagar = { id: string; vencimento: string; valor: number }
export type GruposContas<T> = { vencidas: T[]; semana: T[]; proximas: T[] }

/** Vencidas (antes de hoje), desta semana (hoje e os 6 dias seguintes) e próximas; cada grupo por vencimento. */
export function agruparContas<T extends ContaAPagar>(contas: T[], hoje: string): GruposContas<T> {
  const fimSemana = somarDias(hoje, 6)
  const ordem = [...contas].sort((a, b) => a.vencimento.localeCompare(b.vencimento))
  return {
    vencidas: ordem.filter((c) => c.vencimento < hoje),
    semana: ordem.filter((c) => c.vencimento >= hoje && c.vencimento <= fimSemana),
    proximas: ordem.filter((c) => c.vencimento > fimSemana),
  }
}

/** Total a pagar com vencimento no mês de hoje (vencidas de meses anteriores entram: ainda saem neste mês). */
export function totalDoMes(contas: ContaAPagar[], hoje: string): number {
  const fim = `${hoje.slice(0, 7)}-31`
  return contas.filter((c) => c.vencimento <= fim).reduce((s, c) => s + Math.round(c.valor * 100), 0) / 100
}

/** CNPJ (14) ou CPF (11) só com números; vazio = sem documento. */
export function lerDocumento(texto: string): { valor: string | null } | { erro: string } {
  const n = texto.replace(/\D/g, '')
  if (!n) return { valor: null }
  if (n.length !== 11 && n.length !== 14) return { erro: 'CNPJ com 14 números (ou CPF com 11)' }
  return { valor: n }
}

export function formatarDocumento(n: string | null): string {
  if (!n) return ''
  if (n.length === 14) return `${n.slice(0, 2)}.${n.slice(2, 5)}.${n.slice(5, 8)}/${n.slice(8, 12)}-${n.slice(12)}`
  if (n.length === 11) return `${n.slice(0, 3)}.${n.slice(3, 6)}.${n.slice(6, 9)}-${n.slice(9)}`
  return n
}
