/**
 * Arquivos do ano para o contador (Tata 31/12): extrato e fatura do cartão saem com uma aba por mês. Os meses de antes
 * do app vêm da planilha que já ia para o contador ("01.26", "01.2026"…), guardada como veio, só para completar o arquivo.
 */
import type { CelulaLida } from './faturaCartao'
import { lerValor } from './faturaCartao'
import { normalizar } from './formatos'
import type { Aba, Celula } from './planilha'

export type TipoContador = 'cartao' | 'extrato'
/** `titulo`: a linha de cima do cabeçalho ("Fatura cartão vct 15/01/2026"), quando a aba tem. */
export type AbaAntes = { mes: string; colunas: string[]; linhas: Celula[][]; titulo?: string }
export type AbaMes = Aba & { mes: string }

/** Nome da aba do mês: "12.26" no extrato e "12.2026" no cartão, como nas planilhas que o contador já recebe. */
export const nomeAbaMes = (tipo: TipoContador, mes: string) => `${mes.slice(5, 7)}.${tipo === 'extrato' ? mes.slice(2, 4) : mes.slice(0, 4)}`

/** "01.26", "1.2026" ou "12.2026 Caixa" → "AAAA-MM-01"; outro nome = null. */
export function mesDaAba(nome: string): string | null {
  const m = nome.trim().match(/^(\d{1,2})[.\-/ ](\d{4}|\d{2})(?!\d)/)
  if (!m || +m[1] < 1 || +m[1] > 12) return null
  return `${m[2].length === 2 ? '20' : ''}${m[2]}-${m[1].padStart(2, '0')}-01`
}

function celula(c: CelulaLida, titulo: string): Celula {
  if (c == null || (typeof c === 'string' && !c.trim())) return null
  if (titulo.startsWith('data') && typeof c === 'number' && c > 20000 && c < 80000) {
    const d = new Date(Date.UTC(1899, 11, 30) + Math.floor(c) * 86400000).toISOString()
    return `${d.slice(8, 10)}/${d.slice(5, 7)}/${d.slice(0, 4)}`
  }
  if (titulo.startsWith('valor') || titulo.startsWith('saldo')) {
    // texto só vira dinheiro quando não há dúvida ("1.234,56", "- 314,85", "-400"); "8.671.45" fica como está
    const v = typeof c === 'number' || /^\s*-?\s*[\d.]*\d(,\d{1,2})\s*$|^\s*-?\s*\d+\s*$/.test(c) ? lerValor(c) : null
    return v == null ? c : { reais: v }
  }
  // CNPJ que o Excel virou número perde os zeros da frente
  if (titulo.startsWith('cnpj') && typeof c === 'number') return String(c).padStart(14, '0')
  return c
}

/** Abas dos meses de antes do app (`desde` = primeiro dia do app), do mesmo ano dele. As outras ficam de fora. */
export function lerAntes(abas: { nome: string; grade: CelulaLida[][] }[], desde: string): AbaAntes[] {
  const lidas: AbaAntes[] = []
  for (const a of abas) {
    const mes = mesDaAba(a.nome)
    if (!mes || mes.slice(0, 4) !== desde.slice(0, 4) || mes >= `${desde.slice(0, 7)}-01`) continue
    const cab = a.grade.findIndex((l) => l.some((c) => typeof c === 'string' && normalizar(c).trim().startsWith('data'))
      && l.some((c) => typeof c === 'string' && normalizar(c).trim().startsWith('valor')))
    if (cab < 0) throw new Error(`Não achei o cabeçalho (Data, Valor…) na aba ${a.nome}`)
    const colunas = a.grade[cab].map((c) => (c == null ? '' : String(c).trim()))
    const titulos = colunas.map((c) => normalizar(c))
    const linhas = a.grade.slice(cab + 1).map((l) => l.map((c, i) => celula(c, titulos[i] ?? ''))).filter((l) => l.some((c) => c != null))
    const titulo = a.grade.slice(0, cab).flat().find((c) => typeof c === 'string' && c.trim())
    lidas.push({ mes, colunas, linhas, ...(titulo ? { titulo: String(titulo).trim() } : {}) })
  }
  if (!lidas.length) throw new Error('Não achei nenhuma aba de mês de antes do app (o nome da aba precisa ser como 01.26 ou 01.2026)')
  return lidas.sort((a, b) => a.mes.localeCompare(b.mes))
}

/** Junta as abas do app com as de antes dele, em ordem de mês. No mês que está nas duas, vale a planilha guardada. */
export function juntarAntes(tipo: TipoContador, ano: number, doApp: AbaMes[], antes: AbaAntes[], ate?: string): Aba[] {
  const guardadas = antes.filter((a) => a.mes.startsWith(`${ano}-`) && (!ate || a.mes <= ate))
  const meses = new Set(guardadas.map((a) => a.mes))
  return [...guardadas.map((a) => ({ ...a, nome: nomeAbaMes(tipo, a.mes), ...(tipo === 'cartao' ? { modelo: 'cartao' as const } : {}) })), ...doApp.filter((a) => !meses.has(a.mes))]
    .sort((a, b) => a.mes.localeCompare(b.mes))
    .map(({ mes: _mes, ...aba }) => aba)
}
