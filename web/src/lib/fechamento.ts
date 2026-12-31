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
  cliente: {
    nome: string; contato: { nome: string; principal_paga: boolean }[]
    /** Tata 22/12: onde o cliente mora, como na visão da semana */
    torre?: string | null; apto?: string | null; bairro?: string | null; rua?: string | null; numero?: string | null
    condominio?: { nome: string } | null
  } | null
  pagamento: { valor: number; estornado_em: string | null }[]
  /** ajustes à mão; os "Saldo de …" são o saldo de antes do sistema (U110) */
  ajustes?: AjusteFechamento[]
}
export type AjusteFechamento = { motivo: string; valor: number }
/** Saldo de um mês anterior lançado na ficha: a dívida está na fatura de outro mês (U110) */
export type SaldoLancado = { faturaId: string; mesFatura: string; cliente: string; valor: number; emAberto: number }

export type LinhaFatura = {
  id: string
  cliente: string
  /** "Condomínio Torre Apto", ou o bairro/rua da casa (como na visão da semana); '' sem endereço */
  local: string
  quemPaga: string
  atendimentos: number
  total: number
  saldoAnterior: number
  saldo: number
  situacao: SituacaoFatura
  rotulo: string
  bloqueada: boolean
  /** a cobrança já foi mandada ao cliente */
  enviada: boolean
  reenviar: boolean
  semPreco: number
  /** soma dos "Saldo de …" lançados na ficha, já dentro do total (U110) */
  saldoDeAntes: number
  /** o que ainda falta pagar de antes deste mês (lançado na ficha ou vindo do mês anterior); os pagamentos quitam o mais antigo primeiro */
  devendoDeAntes: number
  /** de que meses/anos é o saldo de antes: "até dezembro de 2026", "novembro de 2026, 2025" */
  periodosDeAntes: string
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

/** Ajuste lançado em "Saldo de antes do sistema" da ficha (motivo "Saldo de novembro de 2026" ou "Saldo de 2025"). */
const PREFIXO_SALDO = 'Saldo de '
export const motivoSaldo = (periodo: string) => `${PREFIXO_SALDO}${periodo}`
const saldosDeAntes = (f: FaturaBanco) => (f.ajustes ?? []).filter((a) => a.motivo.startsWith(PREFIXO_SALDO))

/** atendimentosPorCliente: quantos atendimentos finalizados cada cliente teve no mês */
/** emAberto: o em aberto de cada fatura calculado pelo banco (dívida acumulada; R49). Sem ele, a conta da própria fatura. */
export function montarLinhas(faturas: FaturaBanco[], atendimentosPorCliente: Record<string, number>,
  emAberto: Record<string, number> = {}, mes?: string): LinhaFatura[] {
  return faturas
    .map((f) => {
      const saldo = f.id in emAberto ? Number(emAberto[f.id]) : saldoDaFatura(f)
      const saldoDeAntes = centavos(saldosDeAntes(f).reduce((s, a) => s + Number(a.valor), 0))
      return {
      id: f.id,
      cliente: f.cliente?.nome ?? '',
      local: localDaFatura(f.cliente),
      quemPaga: quemPaga(f.cliente),
      atendimentos: atendimentosPorCliente[f.cliente_id] ?? 0,
      total: Number(f.total),
      saldoAnterior: Number(f.saldo_anterior),
      saldo,
      situacao: f.situacao,
      rotulo: f.bloqueada ? 'mês em andamento' : ROTULO_SITUACAO[f.situacao],
      bloqueada: f.bloqueada,
      enviada: !!f.enviada_em,
      reenviar: f.reenviar,
      semPreco: f.sem_preco,
      saldoDeAntes,
      devendoDeAntes: Math.max(centavos(saldo - (Number(f.total) - saldoDeAntes)), 0),
      periodosDeAntes: [...new Set([
        ...(Number(f.saldo_anterior) !== 0 ? [mes ? `até ${rotuloMes(somarMeses(mes, -1))}` : 'meses anteriores'] : []),
        ...saldosDeAntes(f).map((a) => a.motivo.slice(PREFIXO_SALDO.length)),
      ])].join(', '),
      }
    })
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
  const anteriores = linhas.filter((l) => l.devendoDeAntes > 0)
  return {
    aCobrar: centavos(comSaldo.reduce((s, l) => s + l.saldo, 0)),
    comSaldo: comSaldo.length,
    enviadas: linhas.filter((l) => l.situacao === 'enviada').length,
    prontasParaEnviar: linhas.filter(prontaParaCobrar).length,
    pagas: linhas.filter((l) => l.situacao === 'paga').length,
    // crédito que veio do mês anterior não é dinheiro novo; crédito que sobra não some (R49)
    recebido: centavos(linhas.reduce((s, l) => s + Math.max(l.total + Math.max(l.saldoAnterior, 0) - Math.max(l.saldo, 0), 0), 0)),
    anteriorEmAberto: centavos(anteriores.reduce((s, l) => s + l.devendoDeAntes, 0)),
    clientesAnterior: anteriores.length,
  }
}

/**
 * Abas de "Cobrança" (U87). Cada fatura fica em uma só: a cobrar = tem saldo e ainda não foi enviada (ou mudou
 * depois e pede reenvio), como na fila de envio; enviadas = esperando o pagamento ou a conferência; pagas = quitadas.
 * Nulo = sem nada a cobrar (total zero ou crédito): não aparece, como antes.
 */
export type AbaCobrar = 'a-cobrar' | 'enviadas' | 'pagas'
export function abaDaFatura(l: Pick<LinhaFatura, 'saldo' | 'situacao' | 'enviada' | 'reenviar'>): AbaCobrar | null {
  if (l.situacao === 'paga_conferir') return 'enviadas'
  if (l.saldo > 0) return l.enviada && !l.reenviar ? 'enviadas' : 'a-cobrar'
  return l.situacao === 'paga' ? 'pagas' : null
}
/** Tata 31/12: pronta = já dá para cobrar (está em "A cobrar" e sem mês em andamento), mesmo paga em parte ou a reenviar */
export const prontaParaCobrar = (l: LinhaFatura) => !l.bloqueada && abaDaFatura(l) === 'a-cobrar'
/** Filtros que fazem sentido em cada aba. */
export const FILTROS_DA_ABA: Record<AbaCobrar, Filtro[]> = {
  'a-cobrar': ['todas', 'prontas', 'bloqueadas', 'so_mes', 'saldo_antes'], enviadas: ['todas', 'conferir', 'so_mes', 'saldo_antes'], pagas: ['todas'],
}

export type Filtro = 'todas' | 'com_saldo' | 'prontas' | 'enviadas' | 'conferir' | 'pagas' | 'bloqueadas' | 'so_mes' | 'saldo_antes'
export const FILTROS: [Filtro, string][] = [
  // Tata 20/12: "Com saldo" → "Em aberto", "Bloqueadas" → "Mês em andamento" (cliente ainda tem atendimento agendado no mês); depois "Mês em andamento" → "Andamento"
  ['todas', 'Todas'], ['com_saldo', 'Em aberto'], ['prontas', 'Prontas'], ['enviadas', 'Enviadas'],
  ['conferir', 'A conferir'], ['pagas', 'Pagas'], ['bloqueadas', 'Andamento'],
  // Tata 31/12: os dois juntos dão "Todas"
  ['so_mes', 'Só deste mês'], ['saldo_antes', 'Com saldo de antes'],
]
export function filtrar(linhas: LinhaFatura[], f: Filtro): LinhaFatura[] {
  switch (f) {
    case 'todas': return linhas
    case 'com_saldo': return linhas.filter((l) => l.saldo > 0)
    case 'prontas': return linhas.filter(prontaParaCobrar)
    case 'enviadas': return linhas.filter((l) => l.situacao === 'enviada')
    case 'conferir': return linhas.filter((l) => l.situacao === 'paga_conferir')
    case 'pagas': return linhas.filter((l) => l.situacao === 'paga')
    case 'bloqueadas': return linhas.filter((l) => l.bloqueada)
    case 'so_mes': return linhas.filter((l) => l.devendoDeAntes === 0)
    case 'saldo_antes': return linhas.filter((l) => l.devendoDeAntes > 0)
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

/** Tata 22/12: o lugar do cliente na cobrança, igual à visão da semana (condomínio + torre + apto; casa: bairro ou rua). */
export function localDaFatura(c: FaturaBanco['cliente']): string {
  if (!c) return ''
  if (c.condominio) return [c.condominio.nome, c.torre, c.apto].filter(Boolean).join(' ')
  const rua = c.rua ? [c.rua, c.numero].filter(Boolean).join(', ') : ''
  return [rua, c.bairro].filter(Boolean).join(' · ')
}
