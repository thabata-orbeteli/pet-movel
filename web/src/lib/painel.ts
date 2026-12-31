import type { MetaMes } from './meta'
import type { ContaPagar } from '../dados/contasPagar'
import { cargaItens, diaSemExpediente, limiteDoDia, temMeioExpediente, type Pesos } from './capacidade'
import { diaDaSemana } from './feriados'
import { somarDias } from './planejamento'

export const DIAS_SEMANA = ['', 'Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado', 'Domingo']

/** Variação percentual de `atual` sobre `anterior`; nulo quando não dá para comparar. */
export function variacaoPct(atual: number, anterior: number | null | undefined): number | null {
  if (!anterior) return null
  return Math.round(((atual - anterior) / anterior) * 100)
}

export const dataCurta = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`

/** "1 sem finalizar · 2 serviços sem preço" (dias que passaram, em "Para fazer hoje"). */
export function textoDiaPassado(d: { sem_finalizar: number; sem_preco: number }): string {
  return [
    d.sem_finalizar > 0 && `${d.sem_finalizar} sem finalizar`,
    d.sem_preco > 0 && (d.sem_preco === 1 ? '1 serviço sem preço' : `${d.sem_preco} serviços sem preço`),
  ].filter(Boolean).join(' · ')
}

const centavos = (v: number) => Math.round(v * 100) / 100

/** Valor médio por pet; nulo sem pet atendido. */
export const ticketPorPet = (faturamento: number, pets: number): number | null => (pets > 0 ? centavos(faturamento / pets) : null)

// ---------------------------------------------------------------- Dia: contas para pagar hoje

const ehDomingo = (iso: string) => diaDaSemana(iso) === 'domingo'

/**
 * Dia em que a conta entra no cartão: a que vence no domingo vai para o dia útil seguinte (o banco abre), mesmo que o
 * Pet Móvel não trabalhe nele. `feriadosBanco` = datas dos feriados nacionais e estaduais.
 */
export function diaDePagar(vencimento: string, feriadosBanco: readonly string[]): string {
  if (!ehDomingo(vencimento)) return vencimento
  let dia = vencimento
  while (ehDomingo(dia) || feriadosBanco.includes(dia)) dia = somarDias(dia, 1)
  return dia
}

/** Dia seguinte em que não se paga conta: `motivo` = nome do feriado ou da folga; nulo = a empresa não abre nesse dia da semana. */
export type DiaAntecipar = { data: string; motivo: string | null }

/**
 * Os dias seguidos logo depois de hoje sem expediente ou com feriado nacional ou estadual (Tata 23/12): o que vence neles
 * é para pagar hoje. O feriado entra mesmo quando a van trabalha, porque o banco fecha. Para no primeiro dia normal.
 * O domingo não entra (Tata 31/12): o que vence nele vai para o dia útil seguinte (`diaDePagar`); só não interrompe a sequência.
 */
export function diasParaAntecipar(
  hoje: string,
  diasTrabalho: readonly number[] | null | undefined,
  feriados: readonly { data: string; nome: string; abrangencia: string; meio_expediente?: boolean | null; trabalha?: boolean | null }[],
  max = 14,
): DiaAntecipar[] {
  const saida: DiaAntecipar[] = []
  for (let i = 1; i <= max; i++) {
    const data = somarDias(hoje, i)
    const doDia = feriados.filter((f) => f.data === data && (f.abrangencia === 'nacional' || f.abrangencia === 'estadual' || (f.abrangencia === 'empresa' && !f.meio_expediente)))
    if (!doDia.length && !diaSemExpediente(data, diasTrabalho, feriados)) break
    if (!ehDomingo(data)) saida.push({ data, motivo: doDia[0]?.nome ?? null })
  }
  return saida
}

export type GrupoContas = { chave: string; titulo: string; tipo: 'vencida' | 'hoje' | 'antecipar'; contas: ContaPagar[] }

/** Vencidas, as do domingo que passou, as de hoje e as dos dias sem expediente que vêm logo depois, cada dia no seu grupo. */
export function contasParaPagarHoje(
  contas: readonly ContaPagar[], hoje: string, antecipar: readonly DiaAntecipar[], feriadosBanco: readonly string[],
): GrupoContas[] {
  const dia = (c: ContaPagar) => diaDePagar(c.vencimento, feriadosBanco)
  const deDomingo = contas.filter((c) => ehDomingo(c.vencimento) && dia(c) === hoje)
  const grupos: GrupoContas[] = [
    { chave: 'vencidas', titulo: 'Vencidas', tipo: 'vencida', contas: contas.filter((c) => dia(c) < hoje) },
    { chave: 'domingo', titulo: `Venceram domingo, ${dataCurta(deDomingo[0]?.vencimento ?? hoje)} · pagar hoje`, tipo: 'hoje', contas: deDomingo },
    { chave: 'hoje', titulo: 'Vencem hoje', tipo: 'hoje', contas: contas.filter((c) => c.vencimento === hoje && !ehDomingo(hoje)) },
    ...antecipar.map((d): GrupoContas => ({
      chave: d.data, tipo: 'antecipar', contas: contas.filter((c) => c.vencimento === d.data),
      titulo: `Vencem ${diaDaSemana(d.data).split('-')[0]}, ${dataCurta(d.data)} · ${d.motivo ?? 'sem expediente'}`,
    })),
  ]
  return grupos.filter((g) => g.contas.length > 0)
}

// ---------------------------------------------------------------- Dia: resumo do dia

export type VanResumo = { vanId: string; nome: string; faturado: number; meta: number | null; fechado: boolean }
export type ResumoDia = { faturado: number; meta: number | null; vans: VanResumo[]; caixasFechados: number; terminou: boolean }

/**
 * U117: meta do dia (meta do mês ÷ dias de trabalho) dividida pelas vans que saíram hoje, não por todas as ativas.
 * `terminou` = todas essas vans fecharam o caixa: só aí "não atingiu" aparece em vermelho.
 */
export function resumoDoDia(meta: MetaMes | null, hoje: string, vans: { id: string; nome: string }[], caixasFechados: ReadonlySet<string>): ResumoDia {
  const dia = meta?.dias.find((d) => d.data === hoje)
  const metaDia = dia?.meta ?? null
  const linhas = vans.map((v) => ({
    vanId: v.id, nome: v.nome, fechado: caixasFechados.has(v.id),
    faturado: dia?.vans.find((x) => x.van_id === v.id)?.faturado ?? 0,
    meta: metaDia == null ? null : centavos(metaDia / vans.length),
  }))
  const fechados = linhas.filter((l) => l.fechado).length
  return { faturado: dia?.faturado ?? 0, meta: metaDia, vans: linhas, caixasFechados: fechados, terminou: linhas.length > 0 && fechados === linhas.length }
}

// ---------------------------------------------------------------- Semana

export type AtendimentoVagas = {
  data: string
  van_id: string | null
  situacao: string
  motivo_cancelamento: string | null
  /** false = saiu da agenda antes do dia */
  cancelado_no_dia?: boolean | null
  itens: { pet_id: string | null; servico_id: string | null; feito: boolean | null; servico: { nome: string } | null }[]
}
export type CelulaVaga = { carga: number; limite: number; cor: 'cheia' | 'meia' | 'vazia'; semEquipe: boolean }
export type SemanaVagas = {
  dias: { data: string; folga: string | null; meio: boolean; /** feriado nacional ou estadual: dá para agendar, mas não conta como dia vazio */ feriado: string | null; livres: number | null }[]
  vans: { id: string; nome: string; celulas: (CelulaVaga | null)[] }[]
}

/**
 * Procedimentos agendados ÷ limite de cada van (tosa conta 2). Dia sem expediente não tem vaga; van sem equipe num dia
 * que já tem escala também não. "Livres" só de hoje em diante.
 */
export function vagasDaSemana(args: {
  datas: string[]
  hoje: string
  vans: { id: string; nome: string; limite_pets?: number | null }[]
  atendimentos: AtendimentoVagas[]
  escala: { data: string; van_id: string }[]
  feriados: { data: string; nome: string; abrangencia: string; meio_expediente?: boolean | null; trabalha?: boolean | null }[]
  diasTrabalho?: number[] | null
  limite: number
  pesos: Pesos
}): SemanaVagas {
  const folga = (data: string) => (diaSemExpediente(data, args.diasTrabalho, args.feriados)
    ? args.feriados.find((f) => f.data === data)?.nome ?? 'folga' : null)
  const feriado = (data: string) => args.feriados.find((f) => f.data === data && f.abrangencia !== 'empresa' && f.abrangencia !== 'municipal' && !f.meio_expediente && !f.trabalha)?.nome ?? null
  const comEquipe = new Set(args.escala.map((e) => `${e.data}|${e.van_id}`))
  const temEscala = new Set(args.escala.map((e) => e.data))
  const vans = args.vans.map((v) => ({
    id: v.id, nome: v.nome,
    celulas: args.datas.map((data): CelulaVaga | null => {
      if (folga(data)) return null
      const carga = args.atendimentos
        .filter((a) => a.data === data && a.van_id === v.id && a.situacao !== 'cancelado')
        .reduce((s, a) => s + cargaItens(a.itens.filter((i) => i.feito !== false).map((i) => ({ pet: i.pet_id, servico: i.servico_id })), args.pesos), 0)
      const limite = limiteDoDia(v.limite_pets ?? args.limite, temMeioExpediente(args.feriados.filter((f) => f.data === data)))
      const uso = carga / limite
      return {
        carga: Math.round(carga * 10) / 10, limite, cor: uso >= 0.9 ? 'cheia' : uso < 0.4 ? 'vazia' : 'meia',
        semEquipe: temEscala.has(data) && !comEquipe.has(`${data}|${v.id}`),
      }
    }),
  }))
  return {
    vans,
    dias: args.datas.map((data, i) => ({
      data, folga: folga(data), meio: temMeioExpediente(args.feriados.filter((f) => f.data === data)), feriado: folga(data) ? null : feriado(data),
      livres: folga(data) || feriado(data) || data < args.hoje ? null
        : Math.floor(vans.reduce((s, v) => { const c = v.celulas[i]; return s + (c && !c.semEquipe ? Math.max(0, c.limite - c.carga) : 0) }, 0) + 1e-9),
    })),
  }
}

/** Serviços feitos na semana, do mais feito para o menos. */
export function topServicos(atendimentos: AtendimentoVagas[], max = 3): { nome: string; n: number }[] {
  const conta = new Map<string, number>()
  for (const a of atendimentos) {
    if (a.situacao !== 'finalizado') continue
    for (const i of a.itens) if (i.feito !== false && i.servico) conta.set(i.servico.nome, (conta.get(i.servico.nome) ?? 0) + 1)
  }
  return [...conta].map(([nome, n]) => ({ nome, n })).sort((a, b) => b.n - a.n || a.nome.localeCompare(b.nome, 'pt-BR')).slice(0, max)
}

/**
 * Cancelados da semana por motivo. Só o que caiu no próprio dia: tirar antes é montar a agenda (Thábata 23/12).
 * "Adiantado para…" também não é cancelamento: o banho mudou de dia.
 */
export function canceladosDaSemana(atendimentos: AtendimentoVagas[]): { total: number; texto: string } {
  let viagem = 0, inativo = 0, outros = 0
  for (const a of atendimentos) {
    if (a.situacao !== 'cancelado' || a.cancelado_no_dia === false || a.motivo_cancelamento?.startsWith('Adiantado para')) continue
    if (a.motivo_cancelamento === 'Viagem do cliente') viagem++
    else if (a.motivo_cancelamento === 'Pet inativo') inativo++
    else outros++
  }
  const texto = [
    outros > 0 && `${outros} ${outros === 1 ? 'cancelado' : 'cancelados'} por imprevisto`,
    viagem > 0 && `${viagem} por viagem`,
    inativo > 0 && `${inativo} de pet inativo`,
  ].filter(Boolean).join(' · ')
  return { total: viagem + inativo + outros, texto }
}

/**
 * Faturado de segunda até hoje contra a semana passada até o mesmo dia da semana (comparar meia semana com a semana
 * inteira daria sempre queda). `metas` = os meses que as duas semanas tocam.
 */
export function faturadoSemana(metas: MetaMes[], segunda: string, hoje: string): { atual: number; passadaAteAqui: number; passada: number } {
  const porDia = new Map(metas.flatMap((m) => m.dias.map((d) => [d.data, d.faturado] as const)))
  const soma = (de: string, ate: string) => {
    let s = 0
    for (let d = de; d <= ate; d = somarDias(d, 1)) s += porDia.get(d) ?? 0
    return centavos(s)
  }
  const domingo = somarDias(segunda, 6)
  const ate = hoje < domingo ? hoje : domingo
  return { atual: soma(segunda, ate), passadaAteAqui: soma(somarDias(segunda, -7), somarDias(ate, -7)), passada: soma(somarDias(segunda, -7), somarDias(segunda, -1)) }
}

// ---------------------------------------------------------------- Mês

export type PainelMesBanco = {
  mes: string
  dia: number
  entradas: number
  entradas_anterior: number | null
  saidas: number
  saidas_anterior: number | null
  meses_media: number
  acima_da_media: { categoria: string; valor: number; media: number }[]
  clientes: { atendidos: number; novos: number | null; media: number | null; meses_media: number }
  a_receber: { total: number | null; atrasados: number }
}

/** "Combustível +18%" (o nome vem como "Vans › Combustível") */
export function textoAcimaDaMedia(l: PainelMesBanco['acima_da_media'], max = 3): string {
  return l.slice(0, max).map((c) => `${c.categoria.split('›').pop()!.trim()} +${Math.round((c.valor / c.media - 1) * 100)}%`).join(' · ')
}
