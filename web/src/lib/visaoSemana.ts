// U58 · Visão da semana no Planejamento: grade de segunda a sábado, uma linha por van ativa.
import {
  avisosFeriado, contaComoFeito, descreverCliente, mudouDeDia, somarDias, tipoDoCard,
  type AtendimentoDia, type ClienteDia, type FeriadoDia, type TipoCard, type Van,
} from './planejamento'

export type AtendimentoSemana = {
  id: string
  data: string
  van_id: string
  situacao: AtendimentoDia['situacao']
  /** Tata 21/12: com o endereço, para o Carlos diferenciar nomes parecidos (vem o que o banco mandar; nome é o mínimo) */
  cliente: Pick<ClienteDia, 'cidade' | 'condominio'> & Partial<Omit<ClienteDia, 'cidade' | 'condominio'>>
  itens: { pet_id: string; feito?: boolean | null }[]
  /** Tata 20/12 (opção A): nomes dos clientes na semana, na cor do card da Agenda */
  ordem?: number
  origem?: AtendimentoDia['origem']
  frequencia?: AtendimentoDia['frequencia']
  data_projetada?: string | null
  doPedido?: boolean
  mensalSemDia?: boolean
  adiantou_semanal?: boolean
}
/** Um cliente na célula da semana: nome e cor (a mesma do card; agenda fixa mudada de dia fica amarela). */
export type ClienteSemana = { id: string; nome: string; tipo: TipoCard; cancelado: boolean }
export type FeriadoSemana = FeriadoDia & { data: string }
export type Contagem = { clientes: number; pets: number }
export type DiaSemana = { data: string; avisos: string[]; total: Contagem }
export type CelulaSemana = Contagem & { lista: ClienteSemana[] }
export type Semana = { dias: DiaSemana[]; linhas: { van: Van; celulas: CelulaSemana[] }[] }

/** Segunda-feira da semana da data (AAAA-MM-DD); domingo vai para a semana seguinte, como a grade começa na segunda. */
export function segundaDaSemana(iso: string): string {
  const dow = new Date(`${iso}T00:00:00Z`).getUTCDay()
  return somarDias(iso, dow === 0 ? 1 : 1 - dow)
}

/** Seis dias (segunda a sábado) a partir da segunda. */
export function diasDaSemana(segunda: string): string[] {
  return Array.from({ length: 6 }, (_, i) => somarDias(segunda, i))
}

/** Clientes = atendimentos não cancelados; pets contados por atendimento (pet repetido no mesmo atendimento conta 1;
 * o que foi desmarcado na finalização não conta). */
function contar(lista: AtendimentoSemana[]): Contagem {
  const ativos = lista.filter((a) => a.situacao !== 'cancelado')
  return { clientes: ativos.length, pets: ativos.reduce((n, a) => n + new Set(a.itens.filter(contaComoFeito).map((i) => i.pet_id)).size, 0) }
}

function clienteSemana(a: AtendimentoSemana): ClienteSemana {
  const card = { frequencia: a.frequencia ?? null, origem: a.origem ?? 'projetado', doPedido: a.doPedido, mensalSemDia: a.mensalSemDia, adiantou_semanal: a.adiantou_semanal }
  const tipo = mudouDeDia({ frequencia: card.frequencia, data: a.data, data_projetada: a.data_projetada }) ? 'adiantado' : tipoDoCard(card)
  // mesmo texto do card da Agenda: "Swiss Park L 622 · Priscila" (condomínio) ou "Vila Assunção · Márcia" (casa)
  const nome = descreverCliente({ id: '', torre: null, apto: null, rua: null, numero: null, bairro: null, restricao_horario: null, ...a.cliente, nome: a.cliente.nome ?? '' })
  return { id: a.id, nome, tipo, cancelado: a.situacao === 'cancelado' }
}

function celula(lista: AtendimentoSemana[]): CelulaSemana {
  const ordenada = [...lista].sort((x, y) => (x.ordem ?? 0) - (y.ordem ?? 0))
  return { ...contar(lista), lista: ordenada.filter((a) => a.situacao !== 'cancelado').map(clienteSemana) }
}

export function montarSemana(segunda: string, vans: Van[], atendimentos: AtendimentoSemana[], feriados: FeriadoSemana[]): Semana {
  const datas = diasDaSemana(segunda)
  const doDia = (d: string) => atendimentos.filter((a) => a.data === d)
  return {
    dias: datas.map((d) => ({
      data: d,
      avisos: avisosFeriado(feriados.filter((f) => f.data === d), doDia(d), vans).map((a) => a.texto),
      total: contar(doDia(d)),
    })),
    linhas: vans.map((van) => ({ van, celulas: datas.map((d) => celula(doDia(d).filter((a) => a.van_id === van.id))) })),
  }
}

/** "3 clientes · 4 pets" (singular quando 1). */
export function textoContagem(c: Contagem): string {
  return `${c.clientes} ${c.clientes === 1 ? 'cliente' : 'clientes'} · ${c.pets} ${c.pets === 1 ? 'pet' : 'pets'}`
}
