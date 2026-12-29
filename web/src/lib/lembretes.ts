// Lembretes de amanhã: texto pronto e link do WhatsApp (regras puras, sem banco).
import { normalizar } from './formatos'
import { nomeEmpresa } from './empresa'
import { formatarHora, somarDias } from './planejamento'
import { hojeISO } from './prestadores'

/** Modelo padrão do lembrete com o nome da empresa (U40). */
export const textoPadrao = (empresa: string = nomeEmpresa()): string =>
  `Boa tarde, {nome}! Amanhã, {dia} ({data}), o ${empresa} vai até você para o {serviço} {do/da} {pet(s)}, ` +
  '{período}. Se precisar remarcar, é só responder aqui.'

export type ItemLembrete = {
  pet: { id: string; nome: string; sexo: 'macho' | 'femea' | null }
  servico: { nome: string }
}

export type DadosTexto = {
  /** Nome completo do contato principal de agenda (vai só o primeiro nome). */
  contatoNome: string
  /** AAAA-MM-DD */
  data: string
  itens: ItemLembrete[]
  janelaInicio: string | null
  janelaFim: string | null
  /** Começo de cada janela, quando o cliente tem mais de um atendimento no dia (manhã e tarde). */
  inicios?: string[]
  /** AAAA-MM-DD de hoje, para só dizer "Amanhã" quando for mesmo o dia seguinte. */
  hoje?: string
  /** `empresa.texto_lembrete`; vazio ou nulo usa o padrão. */
  modelo?: string | null
}

const DIAS_SEMANA = ['domingo', 'segunda-feira', 'terça-feira', 'quarta-feira', 'quinta-feira', 'sexta-feira', 'sábado']

/** "terça-feira" (minúsculas). */
export function diaDaSemana(iso: string): string {
  const [a, m, d] = iso.split('-').map(Number)
  return DIAS_SEMANA[new Date(Date.UTC(a, m - 1, d)).getUTCDay()]
}

/** "2026-12-08" → "08/12". */
export function dataCurta(iso: string): string {
  const [, m, d] = iso.split('-')
  return `${d}/${m}`
}

/** "a", "a e b", "a, b e c". */
export function juntarComE(lista: string[]): string {
  if (lista.length <= 1) return lista.join('')
  return `${lista.slice(0, -1).join(', ')} e ${lista[lista.length - 1]}`
}

const doOuDa = (sexo: 'macho' | 'femea' | null) => (sexo === 'femea' ? 'da' : 'do')

type Parte = { servicos: string[]; pet: ItemLembrete['pet'] }

/** Um grupo por pet (na ordem em que aparecem), com os serviços em minúsculas, sem repetir. */
function porPet(itens: ItemLembrete[]): Parte[] {
  const mapa = new Map<string, Parte>()
  for (const i of itens) {
    const g = mapa.get(i.pet.id) ?? { pet: i.pet, servicos: [] }
    const s = i.servico.nome.trim().toLowerCase()
    if (s && !g.servicos.includes(s)) g.servicos.push(s)
    mapa.set(i.pet.id, g)
  }
  return [...mapa.values()]
}

/**
 * Os pedaços do texto que dependem dos pets e serviços:
 * - um pet, ou todos com os mesmos serviços: serviço = "banho e hidratação", {do/da} = "do" ou "da" (um pet)
 *   e {pet(s)} = "Thor" (um pet) ou "do Thor e da Lulu" (vários, com {do/da} vazio);
 * - serviços diferentes por pet: serviço = "banho do Thor e banho e tosa da raça da Lulu", {do/da} e {pet(s)} vazios.
 */
export function pedacosDosPets(itens: ItemLembrete[]): { servico: string; doDa: string; pets: string } {
  const grupos = porPet(itens)
  if (grupos.length === 0) return { servico: '', doDa: '', pets: '' }
  const chave = (g: Parte) => [...g.servicos].sort().join('|')
  const iguais = grupos.every((g) => chave(g) === chave(grupos[0]))
  if (iguais) {
    const servico = juntarComE(grupos[0].servicos)
    if (grupos.length === 1) return { servico, doDa: doOuDa(grupos[0].pet.sexo), pets: grupos[0].pet.nome }
    return { servico, doDa: '', pets: juntarComE(grupos.map((g) => `${doOuDa(g.pet.sexo)} ${g.pet.nome}`)) }
  }
  return {
    servico: juntarComE(grupos.map((g) => `${juntarComE(g.servicos)} ${doOuDa(g.pet.sexo)} ${g.pet.nome}`)),
    doDa: '',
    pets: '',
  }
}

/** Tira espaços duplos e espaço antes de pontuação, linha a linha (quando um marcador fica vazio). */
function limpar(texto: string): string {
  return texto
    .split('\n')
    .map((l) => l.replace(/[ \t]{2,}/g, ' ').replace(/[ \t]+([,.!?;:])/g, '$1').trimEnd())
    .join('\n')
    .trim()
}

/** Período pelo começo da janela: antes do meio-dia é manhã; do meio-dia em diante, tarde. */
export function periodo(inicios: string[]): string {
  const manha = inicios.some((h) => Number(h.split(':')[0]) < 12)
  const tarde = inicios.some((h) => Number(h.split(':')[0]) >= 12)
  if (manha && tarde) return 'de manhã e à tarde'
  if (manha) return 'no período da manhã'
  return tarde ? 'no período da tarde' : 'ao longo do dia'
}

/** Quando o dia não é o seguinte ao de hoje, troca "amanhã" pelo dia da semana ("Na segunda-feira"). */
function semAmanha(modelo: string, data: string): string {
  const na = ['domingo', 'sábado'].includes(diaDaSemana(data)) ? 'no' : 'na'
  const comCaixa = (m: string) => (m.startsWith('A') ? na[0].toUpperCase() + na.slice(1) : na)
  return modelo
    .replace(/(até|de|para)\s+amanhã/gi, '$1 {dia} ({data})')
    .replace(/amanhã\s*,?\s*\{dia\}/gi, (m) => `${comCaixa(m)} {dia}`)
    .replace(/amanhã/gi, (m) => `${comCaixa(m)} {dia} ({data})`)
}

/** Monta o texto do lembrete. Marcadores: {nome} {dia} {data} {serviço} {do/da} {pet(s)} {período} {início} {fim}. */
export function montarTexto(d: DadosTexto): string {
  const escolhido = d.modelo?.trim() ? d.modelo : textoPadrao()
  const modelo = d.data === somarDias(d.hoje ?? hojeISO(), 1) ? escolhido : semAmanha(escolhido, d.data)
  const { servico, doDa, pets } = pedacosDosPets(d.itens)
  const janela = d.janelaInicio && d.janelaFim
  const base = janela ? modelo : modelo.replace(/entre\s+\{in[ií]cio\}\s+e\s+\{fim\}/gi, 'ao longo do dia')
  const valores: Record<string, string> = {
    nome: d.contatoNome.trim().split(/\s+/)[0] ?? '',
    dia: diaDaSemana(d.data),
    data: dataCurta(d.data),
    servico,
    'do/da': doDa,
    'pet(s)': pets,
    periodo: periodo(janela ? (d.inicios ?? [d.janelaInicio!]) : []),
    inicio: janela ? formatarHora(d.janelaInicio!) : '',
    fim: janela ? formatarHora(d.janelaFim!) : '',
  }
  return limpar(base.replace(/\{([^{}]+)\}/g, (m, k: string) => valores[normalizar(k)] ?? m))
}

const soDigitos = (t: string) => t.replace(/\D/g, '')

/** WhatsApp utilizável: pelo menos DDD + número. */
export const temWhatsApp = (w: string | null | undefined): w is string => !!w && soDigitos(w).length >= 10

/** https://wa.me/<só dígitos>?text=<texto codificado> */
export function linkWhatsApp(whatsapp: string, texto: string): string {
  return `https://wa.me/${soDigitos(whatsapp)}?text=${encodeURIComponent(texto)}`
}

// ---------------------------------------------------------------- um lembrete por cliente

export type AtendimentoLembrete = {
  id: string
  van_id: string
  ordem: number
  situacao: string
  janela_inicio: string | null
  janela_fim: string | null
  cliente: {
    id: string
    nome: string
    contatos: { nome: string; whatsapp: string | null; principal_agenda: boolean }[]
  }
  itens: ItemLembrete[]
}

export type Lembrete = {
  clienteId: string
  clienteNome: string
  vanId: string
  vanNome: string
  contatoNome: string
  whatsapp: string
  texto: string
}
export type Pendencia = { clienteId: string; clienteNome: string; motivo: string }

/**
 * Um lembrete por cliente, na ordem das vans (e da lista de cada van). Cancelados não entram; o cliente com
 * dois atendimentos no dia vira um só (itens juntos; janela do começo mais cedo ao fim mais tarde).
 * Sem contato principal de agenda com WhatsApp: pendência.
 */
export function montarLembretes(
  data: string,
  vans: { id: string; nome: string }[],
  atendimentos: AtendimentoLembrete[],
  modelo: string | null,
  hoje: string = hojeISO(),
): { lembretes: Lembrete[]; pendencias: Pendencia[] } {
  const posVan = (id: string) => {
    const i = vans.findIndex((v) => v.id === id)
    return i < 0 ? vans.length : i
  }
  const ordenados = atendimentos
    .filter((a) => a.situacao !== 'cancelado')
    .sort((a, b) => posVan(a.van_id) - posVan(b.van_id) || a.ordem - b.ordem || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))

  const grupos = new Map<string, AtendimentoLembrete[]>()
  for (const a of ordenados) grupos.set(a.cliente.id, [...(grupos.get(a.cliente.id) ?? []), a])

  const lembretes: Lembrete[] = []
  const pendencias: Pendencia[] = []
  for (const [clienteId, lista] of grupos) {
    const cliente = lista[0].cliente
    const contato = cliente.contatos.find((c) => c.principal_agenda && temWhatsApp(c.whatsapp))
    const itens = lista.flatMap((a) => a.itens)
    if (!contato) {
      pendencias.push({ clienteId, clienteNome: cliente.nome, motivo: 'sem contato de agenda' })
      continue
    }
    if (itens.length === 0) {
      pendencias.push({ clienteId, clienteNome: cliente.nome, motivo: 'sem serviço agendado' })
      continue
    }
    const janelas = lista.filter((a) => a.janela_inicio && a.janela_fim)
    const inicios = janelas.map((a) => a.janela_inicio!).sort()
    const inicio = inicios[0] ?? null
    const fim = janelas.map((a) => a.janela_fim!).sort().at(-1) ?? null
    lembretes.push({
      clienteId,
      clienteNome: cliente.nome,
      vanId: lista[0].van_id,
      vanNome: vans.find((v) => v.id === lista[0].van_id)?.nome ?? 'Van',
      contatoNome: contato.nome,
      whatsapp: contato.whatsapp!,
      texto: montarTexto({ contatoNome: contato.nome, data, itens, janelaInicio: inicio, janelaFim: fim, inicios, modelo, hoje }),
    })
  }
  return { lembretes, pendencias }
}

/** Até quantos dias à frente "Lembretes de amanhã" procura o próximo dia com atendimento. */
export const DIAS_A_FRENTE = 3

/**
 * Dia dos lembretes abertos "depois de" uma data: o primeiro dos próximos 3 dias que tem atendimento
 * (no sábado, pula o domingo e abre a segunda). Sem atendimento nenhum, o dia seguinte.
 * `diasComAtendimento`: datas AAAA-MM-DD com algum atendimento não cancelado.
 */
export function diaDosLembretes(depoisDe: string, diasComAtendimento: string[], somar: (iso: string, n: number) => string): string {
  for (let n = 1; n <= DIAS_A_FRENTE; n++) {
    const d = somar(depoisDe, n)
    if (diasComAtendimento.includes(d)) return d
  }
  return somar(depoisDe, 1)
}
