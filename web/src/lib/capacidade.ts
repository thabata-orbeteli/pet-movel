/**
 * U82 (Tata 21/12): capacidade da van e sugestão de encaixe.
 *
 * Capacidade: cada pet conta 1 (o banho) + o peso dos serviços dele no atendimento (Preços: tosa da raça, trimming e
 * stripping +1; desembolo +0,6; os demais 0). Ex.: banho + tosa da raça = 2. Limite por van/dia em Configurações › Empresa
 * (padrão 10, Thábata 23/12). O app nunca sugere passar do limite e só avisa na Agenda; nada é bloqueado.
 *
 * Trânsito: sem serviço de mapas. Aproximação pelas paradas: mesmo condomínio > mesmo complexo > mesmo bairro >
 * bairro vizinho (mesmo começo de CEP, 5 dígitos) > lugar novo no dia.
 */

export type Pesos = ReadonlyMap<string, number>

/** Carga de uma lista de itens (pet + serviço): por pet, 1 + soma dos pesos dos serviços. */
export function cargaItens(itens: { pet: string | null; servico: string | null }[], pesos: Pesos): number {
  const porPet = new Map<string, number>()
  let semPet = 0
  for (const i of itens) {
    if (!i.servico && !i.pet) continue
    const peso = i.servico ? (pesos.get(i.servico) ?? 0) : 0
    if (!i.pet) { semPet += 1 + peso; continue }
    porPet.set(i.pet, (porPet.get(i.pet) ?? 1) + peso)
  }
  return arred([...porPet.values()].reduce((s, v) => s + v, 0) + semPet)
}

const arred = (n: number) => Math.round(n * 10) / 10

/** "9,6" / "10" */
export function formatarCarga(n: number): string {
  return arred(n).toLocaleString('pt-BR', { maximumFractionDigits: 1 })
}

/** Na Agenda: "11 de 10" e se passou do limite. */
export function rotuloCarga(carga: number, limite: number): { texto: string; acima: boolean } {
  return { texto: `${formatarCarga(carga)} de ${limite}`, acima: carga > limite + 1e-9 }
}

// ---------------------------------------------------------------- proximidade

export type Local = {
  condominioId: string | null
  complexo: string | null
  bairro: string | null
  cep: string | null
}

/** 0 mesmo condomínio · 1 mesmo complexo · 2 mesmo bairro · 3 bairro vizinho (CEP) · 4 lugar novo */
export type Proximidade = 0 | 1 | 2 | 3 | 4

const norm = (s: string | null | undefined) =>
  (s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim().toLowerCase()
const cep5 = (s: string | null | undefined) => {
  const d = (s ?? '').replace(/\D/g, '')
  return d.length >= 5 ? d.slice(0, 5) : ''
}

export function proximidade(a: Local, b: Local): Proximidade {
  if (a.condominioId && a.condominioId === b.condominioId) return 0
  if (norm(a.complexo) && norm(a.complexo) === norm(b.complexo)) return 1
  if (norm(a.bairro) && norm(a.bairro) === norm(b.bairro)) return 2
  if (cep5(a.cep) && cep5(a.cep) === cep5(b.cep)) return 3
  return 4
}

export const MOTIVO_PROXIMIDADE: Record<Proximidade, string> = {
  0: 'já vai ao mesmo condomínio',
  1: 'já vai ao mesmo complexo',
  2: 'já vai ao mesmo bairro',
  3: 'já vai a um bairro vizinho',
  4: 'tem vaga',
}

// ---------------------------------------------------------------- sugestão de encaixe

/** Uma van num dia, com a carga já agendada e os lugares por onde ela passa. */
export type VanNoDia = {
  data: string
  vanId: string
  vanNome: string
  carga: number
  locais: Local[]
  /** limite próprio da van (U90); vazio = o da empresa */
  limite?: number | null
}

export type Sugestao = VanNoDia & { proximidade: Proximidade; cargaDepois: number; motivo: string; limiteVan: number }

/**
 * Até `max` sugestões (dia + van) para encaixar um cliente: só onde cabe no limite, da mais próxima para a menos;
 * empate: o dia mais cedo, depois a van mais vazia.
 */
export function sugerirEncaixe(opcoes: VanNoDia[], local: Local, cargaNova: number, limite: number, max = 3): Sugestao[] {
  return opcoes
    .filter((o) => o.carga + cargaNova <= (o.limite ?? limite) + 1e-9)
    .map((o) => {
      const p = o.locais.reduce<Proximidade>((m, l) => Math.min(m, proximidade(local, l)) as Proximidade, 4)
      return { ...o, proximidade: p, cargaDepois: arred(o.carga + cargaNova), motivo: MOTIVO_PROXIMIDADE[p], limiteVan: o.limite ?? limite }
    })
    .sort((a, b) => a.proximidade - b.proximidade || a.data.localeCompare(b.data) || a.carga - b.carga
      || a.vanNome.localeCompare(b.vanNome, 'pt-BR', { numeric: true }))
    .slice(0, max)
}

// ---------------------------------------------------------------- montar as vans de cada dia

export type AtendimentoCarga = {
  data: string
  van_id: string
  situacao: string
  local: Local
  itens: { pet: string | null; servico: string | null }[]
}

type FeriadoExpediente = { abrangencia: string; meio_expediente?: boolean | null; trabalha?: boolean | null }

/** Fecha a empresa: folga "Sem expediente" ou feriado nacional/estadual em que o Carlos disse que não trabalha. */
export const fechaEmpresa = (f: FeriadoExpediente) =>
  (f.abrangencia === 'empresa' ? !f.meio_expediente : f.abrangencia !== 'municipal' && f.trabalha === false)

/** Meio expediente corta o limite da van pela metade, para baixo: 10 vira 5 (Thábata 23/12). */
export const temMeioExpediente = (feriadosDoDia: readonly FeriadoExpediente[]) =>
  feriadosDoDia.some((f) => f.abrangencia === 'empresa' && !!f.meio_expediente)
export const limiteDoDia = (limite: number, meioExpediente: boolean) => (meioExpediente ? Math.max(1, Math.floor(limite / 2)) : limite)

/** Dia sem expediente: fora dos dias de trabalho, folga da empresa ou feriado em que não se trabalha. */
export function diaSemExpediente(
  data: string,
  diasTrabalho: readonly number[] | null | undefined,
  feriados: readonly ({ data: string } & FeriadoExpediente)[],
): boolean {
  const iso = ((new Date(`${data}T12:00:00`).getDay() + 6) % 7) + 1 // 1 = segunda … 7 = domingo
  if (!(diasTrabalho ?? [1, 2, 3, 4, 5, 6]).includes(iso)) return true
  return feriados.some((f) => f.data === data && fechaEmpresa(f))
}

/**
 * Todas as vans de todos os dias (com expediente) e a carga de cada uma. Dia com escala lançada: só as vans com
 * equipe; dia ainda sem escala: todas as vans ativas.
 */
export function montarVansNosDias(args: {
  datas: string[]
  vans: { id: string; nome: string; limite_pets?: number | null }[]
  atendimentos: AtendimentoCarga[]
  escala: { data: string; van_id: string }[]
  feriados: ({ data: string } & FeriadoExpediente)[]
  diasTrabalho?: readonly number[] | null
  pesos: Pesos
  /** limite da empresa, para a van sem limite próprio */
  limite: number
}): VanNoDia[] {
  const saida: VanNoDia[] = []
  for (const data of args.datas) {
    if (diaSemExpediente(data, args.diasTrabalho, args.feriados)) continue
    const meio = temMeioExpediente(args.feriados.filter((f) => f.data === data))
    const comEquipe = new Set(args.escala.filter((e) => e.data === data).map((e) => e.van_id))
    for (const v of args.vans) {
      if (comEquipe.size && !comEquipe.has(v.id)) continue
      const doDia = args.atendimentos.filter((a) => a.data === data && a.van_id === v.id && a.situacao !== 'cancelado')
      saida.push({
        data,
        vanId: v.id,
        vanNome: v.nome,
        carga: arred(doDia.reduce((s, a) => s + cargaItens(a.itens, args.pesos), 0)),
        locais: doDia.map((a) => a.local),
        limite: limiteDoDia(v.limite_pets ?? args.limite, meio),
      })
    }
  }
  return saida
}

/** Próximos `n` dias a partir de `inicio` (AAAA-MM-DD), incluindo ele. */
export function proximasDatas(inicio: string, n: number): string[] {
  const d = new Date(`${inicio}T12:00:00`)
  return Array.from({ length: n }, (_, i) => {
    const x = new Date(d)
    x.setDate(d.getDate() + i)
    return x.toLocaleDateString('sv-SE')
  })
}

// ---------------------------------------------------------------- U90: aprender com os toques

/** Chave da dupla do dia numa van: ids da escala em ordem (igual à do banco em `tempos_reais`). */
export function chaveDupla(escala: readonly { van_id: string; prestador_id: string }[], vanId: string): string | null {
  const ids = escala.filter((e) => e.van_id === vanId).map((e) => e.prestador_id).sort()
  return ids.length ? ids.join(',') : null
}

/** "Cabe mais 1 pet": a van já chegou ao limite, mas a dupla do dia costuma dar conta de mais. */
export function cabeMaisUm(carga: number, limite: number, sugeridoDupla: number | null | undefined): boolean {
  return sugeridoDupla != null && carga + 1 > limite + 1e-9 && carga + 1 <= sugeridoDupla + 1e-9
}
