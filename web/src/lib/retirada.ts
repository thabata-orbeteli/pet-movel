/** Retirada do sócio e Capital Pet do mês (U27). */
export type RetiradaVan = { van_id: string; nome: string; ativa: boolean; resultado: number; retirada: number | null; sobra: number | null }
export type RetiradaConfirmada = {
  valor: number; pro_labore: number; distribuicao: number; sugerida: number | null; confirmado_em: string
}
/** Retirada de um sócio no mês (U33). */
export type RetiradaSocioMes = {
  socio_id: string; nome: string; cpf: string | null; ativo: boolean
  pro_labore_padrao: number | null; retirada_padrao: number | null; sugerida: number | null
  confirmada: RetiradaConfirmada | null
}
export type RetiradaResumo = {
  mes: string
  fechado: boolean
  retirada_padrao: number | null
  pro_labore_padrao: number | null
  resultado: number
  sugerida: number | null
  socios: RetiradaSocioMes[]
  socios_pendentes: number
  confirmada: RetiradaConfirmada | null
  /** dinheiro do mês: o que entrou e o que saiu, sem a retirada dos sócios (Tata 30/12) */
  entrou?: number
  saiu?: number
  /** entrou − saiu − o que foi dos sócios */
  capital_pet: number | null
  capital_acumulado: number | null
  meses_confirmados: number
  vans: RetiradaVan[]
}

/** Retiradas lançadas ao longo do mês e saldo de cada sócio (Tata 20/12). */
export type TipoRetirada = 'pro_labore' | 'distribuicao'
export type RetiradaLancamento = { id: string; data: string; tipo: TipoRetirada; valor: number; observacao: string | null; partes: ParteRetirada[]
  /** depositado pelo parceiro na conta pessoal do sócio: não saiu da conta da empresa */
  parceiro?: string | null
  /** veio sozinho do relatório do parceiro: acompanha o relatório e não se apaga à mão */
  automatico?: boolean
}
/** Pedaço de uma retirada que é da empresa: conta (ligada ou só descrita) ou reserva que fica com o sócio (Tata 30/12). */
export type ParteRetirada = { tipo: 'conta' | 'reserva'; descricao: string; valor: number | null; lancamento_id?: string | null; semana_id?: string | null }
/** Conta da empresa que o sócio paga na conta pessoal: falta pegar, já pegou, ou paga com a reserva. */
export type ContaEmpresa = {
  id: string; descricao: string; valor: number; vencimento: string; parcela: string | null
  /** mês em que a conta entra (AAAA-MM-01) */
  mes?: string
  situacao: 'falta' | 'pegou' | 'reserva'; pego_em: string | null
}
export type SemanaLivre = { id: string; nome: string; semana: string; livre: number }
export type SaldoSocio = {
  socio_id: string; nome: string; ativo: boolean
  retirada_padrao: number | null; sugerida: number | null
  /** o que passou (negativo) ou sobrou (positivo) dos meses anteriores */
  saldo_anterior: number
  /** padrão enquanto o mês corre; pelo resultado depois que o mês termina */
  direito: number | null
  retirado: number; pro_labore: number; distribuicao: number
  saldo_desde: string | null; saldo_inicial: number
  /** da retirada: contas da empresa e reserva; e o que ficou com o sócio */
  da_empresa: number; dele: number
  /** do retirado, o que veio direto de parceiro (Adriano) e não saiu da conta da empresa */
  de_parceiro: number
  /** contas do sócio que a empresa paga (convênio) */
  contas_dele: number
  contas_dele_lista: { id: string; descricao: string; valor: number }[]
  /** passou do direito e não desconta do mês seguinte */
  extra: number
  /** saldo anterior − o que ficou com ele no mês; negativo = adiantado */
  a_receber: number
  /** dinheiro da empresa que ainda está com o sócio */
  reserva: number
  reserva_usos: { id: string; data: string; descricao: string; valor: number }[]
  contas_empresa: ContaEmpresa[]
  /** saldo + direito + extra − contas dele − o que ficou com ele; negativo = passou (desconta do mês seguinte) */
  pode_retirar: number | null
  lancamentos: RetiradaLancamento[]
  /** saídas do extrato para o sócio ainda não lançadas (Tata 20/12) */
  no_extrato: LinhaExtratoRetirada[]
}
export type LinhaExtratoRetirada = { id: string; data: string; valor: number; nome: string | null; tipo: TipoRetirada }
export type RetiradaSaldo = { mes: string; mes_terminou: boolean; socios: SaldoSocio[]; semanas: SemanaLivre[] }

const centavos = (v: number) => Math.round(v * 100)
export const somarPartes = (partes: ParteRetirada[]) => partes.reduce((t, p) => t + centavos(p.valor || 0), 0) / 100

/** Um prestador no mês inteiro: as semanas pagas dele (a semana conta no mês do sábado). */
export type PrestadorMes = { chave: string; rotulo: string; semanas: SemanaLivre[]; livre: number }
const MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro']
export const rotuloSemana = (w: { nome: string; semana: string }) => `${w.nome} · semana de ${w.semana.slice(8, 10)}/${w.semana.slice(5, 7)}`
const descricaoSobra = (rotulo: string) => `Sobra para prestador: ${rotulo}`

/** Agrupa as semanas livres (e as que já estão nesta retirada, com o valor delas) por prestador e mês. */
export function prestadoresDoMes(semanas: SemanaLivre[]): PrestadorMes[] {
  const grupos = new Map<string, PrestadorMes>()
  for (const w of [...semanas].sort((a, b) => a.semana.localeCompare(b.semana))) {
    const sabado = new Date(`${w.semana}T12:00:00Z`)
    sabado.setUTCDate(sabado.getUTCDate() + ((6 - sabado.getUTCDay() + 7) % 7))
    const mes = sabado.toISOString().slice(0, 7)
    const chave = `${mes}|${w.nome}`
    const g = grupos.get(chave) ?? { chave, rotulo: `${w.nome} · ${MESES[Number(mes.slice(5)) - 1]}`, semanas: [], livre: 0 }
    g.semanas.push(w)
    g.livre = (centavos(g.livre) + centavos(w.livre)) / 100
    grupos.set(chave, g)
  }
  return [...grupos.values()].sort((a, b) => b.chave.slice(0, 7).localeCompare(a.chave.slice(0, 7)) || a.rotulo.localeCompare(b.rotulo, 'pt-BR'))
}

/** As partes de um prestador no mês: paga as semanas em ordem com o valor retirado; o que sobrar fica de saldo (reserva). */
export function partesDoPrestador(g: PrestadorMes, valor: number | null): ParteRetirada[] {
  let resto = centavos(valor || 0)
  const partes: ParteRetirada[] = []
  for (const w of g.semanas) {
    const v = Math.min(resto, centavos(w.livre))
    if (v <= 0) break
    partes.push({ tipo: 'conta', semana_id: w.id, descricao: rotuloSemana(w), valor: v / 100 })
    resto -= v
  }
  if (resto > 0) partes.push({ tipo: 'reserva', descricao: descricaoSobra(g.rotulo), valor: resto / 100 })
  return partes
}
export const parteDoPrestador = (g: PrestadorMes, p: ParteRetirada) =>
  (!!p.semana_id && g.semanas.some((w) => w.id === p.semana_id)) || (p.tipo === 'reserva' && p.descricao === descricaoSobra(g.rotulo))

/** Semanas livres mais as que já estão na retirada aberta: ao salvar, as partes dela são refeitas do zero. */
export function semanasParaDividir(livres: SemanaLivre[], partes: ParteRetirada[], mes: string): SemanaLivre[] {
  const daRetirada = partes.flatMap((p): SemanaLivre[] => {
    const m = p.semana_id ? /^(.*) · semana de (\d\d)\/(\d\d)$/.exec(p.descricao) : null
    if (!m) return []
    // a descrição não tem o ano: em janeiro, a semana de dezembro é do ano anterior
    const ano = Number(mes.slice(0, 4)) - (Number(m[3]) > Number(mes.slice(5, 7)) ? 1 : 0)
    return [{ id: p.semana_id!, nome: m[1], semana: `${ano}-${m[3]}-${m[2]}`, livre: p.valor ?? 0 }]
  })
  const juntas = new Map(livres.map((w) => [w.id, w]))
  for (const w of daRetirada) {
    const l = juntas.get(w.id)
    juntas.set(w.id, l ? { ...l, livre: (centavos(l.livre) + centavos(w.livre)) / 100 } : w)
  }
  return [...juntas.values()]
}

/** Quanto transferir agora: o que o sócio tem a receber de meses fechados e as contas da empresa que ele ainda não pegou. */
export function aTransferir(s: SaldoSocio): { dele: number; contas: number; total: number } {
  const dele = Math.max(centavos(s.a_receber), 0)
  const contas = s.contas_empresa.filter((c) => c.situacao === 'falta').reduce((t, c) => t + centavos(c.valor), 0)
  return { dele: dele / 100, contas: contas / 100, total: (dele + contas) / 100 }
}

/** Texto da sugestão: por que o sistema sugere esse valor. */
export function motivoSugestao(r: RetiradaResumo): string {
  if (r.socios.length === 0) return 'Nenhum sócio cadastrado (Empresa › Sócios).'
  if (r.retirada_padrao == null) return 'Sem retirada padrão cadastrada (Empresa › Sócios): digite quanto cada um pegou.'
  if (r.resultado <= 0) return 'O resultado do mês ficou negativo ou zero: a sugestão é não retirar.'
  if (r.resultado < r.retirada_padrao)
    return 'O resultado do mês ficou abaixo da soma das retiradas padrão: a sugestão é o resultado, dividido pela retirada padrão de cada sócio.'
  return 'A sugestão é a retirada padrão de cada sócio.'
}
