/**
 * Fechamento e cobrança (T49): rótulos, saldo de cada fatura e números do mês.
 * "Quem deve" sai do saldo (saldo anterior + total − pagamentos não estornados), nunca da situação.
 */
export type SituacaoFatura = 'pronta' | 'enviada' | 'paga_parcial' | 'paga_conferir' | 'paga'

export type FaturaBanco = {
  id: string
  cliente_id: string
  total: number
  saldo_anterior: number
  situacao: SituacaoFatura
  bloqueada: boolean
  sem_preco: number
  enviada_em: string | null
  reenviar: boolean
  cliente: { nome: string; contato: { nome: string; principal_paga: boolean }[] } | null
  pagamento: { valor: number; estornado_em: string | null }[]
}

export type LinhaFatura = {
  id: string
  cliente: string
  quemPaga: string
  atendimentos: number
  total: number
  saldoAnterior: number
  saldo: number
  situacao: SituacaoFatura
  rotulo: string
  bloqueada: boolean
  reenviar: boolean
  semPreco: number
}

const MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro']

/** '2026-11-01' → 'novembro de 2026' */
export function rotuloMes(mes: string): string {
  const [a, m] = mes.split('-').map(Number)
  return `${MESES[m - 1]} de ${a}`
}
/** primeiro dia do mês de uma data 'AAAA-MM-DD' */
export function inicioMes(data: string): string {
  return `${data.slice(0, 7)}-01`
}
export function somarMeses(mes: string, n: number): string {
  const [a, m] = mes.split('-').map(Number)
  const t = a * 12 + (m - 1) + n
  return `${Math.floor(t / 12)}-${String((t % 12) + 1).padStart(2, '0')}-01`
}

export const ROTULO_SITUACAO: Record<SituacaoFatura, string> = {
  pronta: 'pronta', enviada: 'enviada', paga_parcial: 'paga parcial', paga_conferir: 'paga a conferir', paga: 'paga',
}

const centavos = (v: number) => Math.round(v * 100) / 100

export function saldoDaFatura(f: Pick<FaturaBanco, 'total' | 'saldo_anterior' | 'pagamento'>): number {
  const pago = f.pagamento.filter((p) => !p.estornado_em).reduce((s, p) => s + Number(p.valor), 0)
  return centavos(Number(f.saldo_anterior) + Number(f.total) - pago)
}

export function quemPaga(c: FaturaBanco['cliente']): string {
  if (!c) return ''
  const principal = c.contato.find((x) => x.principal_paga)
  return principal?.nome ?? 'sem pagador'
}

/** atendimentosPorCliente: quantos atendimentos finalizados cada cliente teve no mês */
/** emAberto: o em aberto de cada fatura calculado pelo banco (dívida acumulada; R49). Sem ele, a conta da própria fatura. */
export function montarLinhas(faturas: FaturaBanco[], atendimentosPorCliente: Record<string, number>,
  emAberto: Record<string, number> = {}): LinhaFatura[] {
  return faturas
    .map((f) => ({
      id: f.id,
      cliente: f.cliente?.nome ?? '',
      quemPaga: quemPaga(f.cliente),
      atendimentos: atendimentosPorCliente[f.cliente_id] ?? 0,
      total: Number(f.total),
      saldoAnterior: Number(f.saldo_anterior),
      saldo: f.id in emAberto ? Number(emAberto[f.id]) : saldoDaFatura(f),
      situacao: f.situacao,
      rotulo: f.bloqueada ? 'mês em andamento' : ROTULO_SITUACAO[f.situacao],
      bloqueada: f.bloqueada,
      reenviar: f.reenviar,
      semPreco: f.sem_preco,
    }))
    .sort((a, b) => a.cliente.localeCompare(b.cliente, 'pt-BR'))
}

export type Numeros = {
  aCobrar: number
  comSaldo: number
  enviadas: number
  prontasParaEnviar: number
  pagas: number
  /** o que já entrou nessas faturas (pagamentos não estornados) */
  recebido: number
  anteriorEmAberto: number
  clientesAnterior: number
}

export function numerosDoMes(linhas: LinhaFatura[]): Numeros {
  const comSaldo = linhas.filter((l) => l.saldo > 0)
  const anteriores = linhas.filter((l) => l.saldoAnterior > 0)
  return {
    aCobrar: centavos(comSaldo.reduce((s, l) => s + l.saldo, 0)),
    comSaldo: comSaldo.length,
    enviadas: linhas.filter((l) => l.situacao === 'enviada').length,
    prontasParaEnviar: comSaldo.filter((l) => !l.bloqueada && (l.situacao === 'pronta' || l.reenviar)).length,
    pagas: linhas.filter((l) => l.situacao === 'paga').length,
    // crédito que veio do mês anterior não é dinheiro novo; crédito que sobra não some (R49)
    recebido: centavos(linhas.reduce((s, l) => s + Math.max(l.total + Math.max(l.saldoAnterior, 0) - Math.max(l.saldo, 0), 0), 0)),
    anteriorEmAberto: centavos(anteriores.reduce((s, l) => s + l.saldoAnterior, 0)),
    clientesAnterior: anteriores.length,
  }
}

export type Filtro = 'todas' | 'com_saldo' | 'prontas' | 'enviadas' | 'conferir' | 'pagas' | 'bloqueadas'
export const FILTROS: [Filtro, string][] = [
  // Tata 20/12: "Com saldo" → "Em aberto", "Bloqueadas" → "Mês em andamento" (cliente ainda tem atendimento agendado no mês); depois "Mês em andamento" → "Andamento"
  ['todas', 'Todas'], ['com_saldo', 'Em aberto'], ['prontas', 'Prontas'], ['enviadas', 'Enviadas'],
  ['conferir', 'A conferir'], ['pagas', 'Pagas'], ['bloqueadas', 'Andamento'],
]
export function filtrar(linhas: LinhaFatura[], f: Filtro): LinhaFatura[] {
  switch (f) {
    case 'todas': return linhas
    case 'com_saldo': return linhas.filter((l) => l.saldo > 0)
    case 'prontas': return linhas.filter((l) => !l.bloqueada && l.situacao === 'pronta')
    case 'enviadas': return linhas.filter((l) => l.situacao === 'enviada')
    case 'conferir': return linhas.filter((l) => l.situacao === 'paga_conferir')
    case 'pagas': return linhas.filter((l) => l.situacao === 'paga')
    case 'bloqueadas': return linhas.filter((l) => l.bloqueada)
  }
}

/**
 * Períodos para o saldo de antes (U09): os 24 meses anteriores ao mês atual ("dezembro de 2026") e os 5 anos
 * anteriores inteiros ("ano de 2025"). O rótulo vira o motivo do ajuste: "Saldo de dezembro de 2026".
 */
export function periodosSaldo(mesAtual: string): { valor: string; rotulo: string }[] {
  const meses = Array.from({ length: 24 }, (_, i) => somarMeses(mesAtual, -(i + 1)))
    .map((m) => ({ valor: m.slice(0, 7), rotulo: rotuloMes(m) }))
  const ano = Number(mesAtual.slice(0, 4))
  const anos = Array.from({ length: 5 }, (_, i) => ano - 1 - i).map((a) => ({ valor: String(a), rotulo: `ano de ${a}` }))
  return [...meses, ...anos]
}
