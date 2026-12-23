/**
 * Rotina da van (U14): tarefas recorrentes (dias da semana ou a cada N dias a partir de uma data).
 * Na van aparece a última ocorrência de cada tarefa até ela ser feita ("atrasada desde segunda");
 * a próxima ocorrência substitui a anterior. Datas em 'AAAA-MM-DD' (dia de São Paulo).
 * A mesma regra está no banco (priv.rotina_ocorre).
 */

export const FUNCOES_ROTINA = ['registrar_rotina']

export const DIAS_SEMANA = ['Domingo', 'Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado']
export const DIAS_CURTOS = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb']

export type TarefaRotina = {
  id: string
  nome: string
  /** nulo = todas as vans */
  vanId: string | null
  /** 0 = domingo; nulo quando é "a cada N dias" */
  diasSemana: number[] | null
  aCadaDias: number | null
  dataInicio: string
  ativo: boolean
}

export type RegistroRotina = {
  id: string; tarefaId: string; vanId: string; data: string; feito: boolean
  quem: string | null; quemNome: string; comentario: string | null; hora: string
  /** ainda no celular */
  aEnviar?: boolean
}

const MS_DIA = 86_400_000
const emDias = (d: string) => Math.round(Date.UTC(+d.slice(0, 4), +d.slice(5, 7) - 1, +d.slice(8, 10)) / MS_DIA)
const deDias = (n: number) => new Date(n * MS_DIA).toISOString().slice(0, 10)
export const somarDias = (d: string, n: number) => deDias(emDias(d) + n)
export const diaDaSemana = (d: string) => new Date(emDias(d) * MS_DIA).getUTCDay()

export function ocorre(t: Pick<TarefaRotina, 'diasSemana' | 'aCadaDias' | 'dataInicio'>, data: string): boolean {
  if (data < t.dataInicio) return false
  if (t.diasSemana) return t.diasSemana.includes(diaDaSemana(data))
  const n = t.aCadaDias ?? 0
  return n > 0 && (emDias(data) - emDias(t.dataInicio)) % n === 0
}

/** Última ocorrência em `data` ou antes dela; nula antes do início. */
export function ultimaOcorrencia(t: Pick<TarefaRotina, 'diasSemana' | 'aCadaDias' | 'dataInicio'>, data: string): string | null {
  if (data < t.dataInicio) return null
  if (t.diasSemana) {
    for (let i = 0; i < 7; i++) {
      const d = somarDias(data, -i)
      if (d < t.dataInicio) return null
      if (t.diasSemana.includes(diaDaSemana(d))) return d
    }
    return null
  }
  const n = t.aCadaDias ?? 0
  if (n <= 0) return null
  return somarDias(data, -((emDias(data) - emDias(t.dataInicio)) % n))
}

/** "seg, qua, sex" · "todo dia" · "a cada 15 dias desde 01/12" */
export function textoFrequencia(t: Pick<TarefaRotina, 'diasSemana' | 'aCadaDias' | 'dataInicio'>): string {
  if (t.diasSemana) {
    if (t.diasSemana.length === 7) return 'todo dia'
    return [...t.diasSemana].sort((a, b) => a - b).map((d) => DIAS_CURTOS[d]).join(', ')
  }
  const desde = `${t.dataInicio.slice(8, 10)}/${t.dataInicio.slice(5, 7)}`
  return t.aCadaDias === 1 ? `todo dia desde ${desde}` : `a cada ${t.aCadaDias} dias desde ${desde}`
}

/** "atrasada desde segunda" (até 6 dias) ou "atrasada desde 01/12". */
export function textoAtrasada(data: string, hoje: string): string {
  const dias = emDias(hoje) - emDias(data)
  if (dias === 1) return 'atrasada desde ontem'
  if (dias < 7) return `atrasada desde ${DIAS_SEMANA[diaDaSemana(data)].toLowerCase()}`
  return `atrasada desde ${data.slice(8, 10)}/${data.slice(5, 7)}`
}

export type ItemRotina = {
  tarefa: TarefaRotina
  /** a ocorrência que o item cobre */
  data: string
  atrasada: boolean
  situacao: 'pendente' | 'nao_fiz' | 'feito'
  /** a última resposta desta ocorrência */
  resposta: RegistroRotina | null
}

/**
 * O que a aba Rotina mostra hoje: por tarefa ativa da van (ou de todas), a última ocorrência até hoje.
 * Sem "Feito": aparece (hoje ou atrasada). Com "Feito": aparece só se a ocorrência é de hoje (para a equipe ver que foi).
 * "Não feito" não tira a tarefa: atrasada continua até ser feita.
 */
export function itensDoDia(tarefas: TarefaRotina[], registros: RegistroRotina[], vanId: string, hoje: string): ItemRotina[] {
  const itens: ItemRotina[] = []
  for (const t of tarefas) {
    if (!t.ativo || (t.vanId && t.vanId !== vanId)) continue
    const data = ultimaOcorrencia(t, hoje)
    if (!data) continue
    const daOcorrencia = registros
      .filter((r) => r.tarefaId === t.id && r.vanId === vanId && r.data === data)
      .sort((a, b) => a.hora.localeCompare(b.hora))
    const feito = daOcorrencia.find((r) => r.feito) ?? null
    if (feito && data !== hoje) continue
    itens.push({
      tarefa: t, data, atrasada: data < hoje,
      situacao: feito ? 'feito' : daOcorrencia.length ? 'nao_fiz' : 'pendente',
      resposta: feito ?? daOcorrencia.at(-1) ?? null,
    })
  }
  const peso = { pendente: 0, nao_fiz: 1, feito: 2 }
  return itens.sort((a, b) => peso[a.situacao] - peso[b.situacao] || a.data.localeCompare(b.data) || a.tarefa.nome.localeCompare(b.tarefa.nome))
}

type Pendente = { id: string; funcao: string; args: Record<string, unknown>; hora: string }

/** Junta as respostas que ainda estão no celular às do banco. */
export function aplicarPendentesRotina(registros: RegistroRotina[], pendentes: Pendente[], nome: (id: string) => string, vanId: string): RegistroRotina[] {
  const lista = [...registros]
  for (const a of pendentes) {
    if (a.funcao !== 'registrar_rotina' || lista.some((r) => r.id === a.args.p_id)) continue
    const quem = String(a.args.p_quem)
    lista.push({
      id: String(a.args.p_id), tarefaId: String(a.args.p_tarefa), vanId, data: String(a.args.p_data), feito: Boolean(a.args.p_feito),
      quem, quemNome: nome(quem), comentario: (a.args.p_comentario as string | null) ?? null, hora: a.hora, aEnviar: true,
    })
  }
  return lista
}

export type LinhaHistorico = { data: string; situacao: 'Feito' | 'Não feito' | 'Sem resposta' | 'Hoje, sem resposta'; quem: string; comentario: string; hora: string | null }

/** Histórico de uma tarefa numa van entre `de` e `ate`: cada ocorrência com as respostas (ou "Sem resposta"). Mais recente primeiro. */
export function historico(t: TarefaRotina, registros: RegistroRotina[], vanId: string, de: string, ate: string, hoje: string): LinhaHistorico[] {
  const linhas: LinhaHistorico[] = []
  const fim = ate < hoje ? ate : hoje
  for (let d = fim; d >= de && d >= t.dataInicio; d = somarDias(d, -1)) {
    const daOcorrencia = registros.filter((r) => r.tarefaId === t.id && r.vanId === vanId && r.data === d)
    if (!ocorre(t, d) && daOcorrencia.length === 0) continue
    if (daOcorrencia.length === 0) {
      linhas.push({ data: d, situacao: d === hoje ? 'Hoje, sem resposta' : 'Sem resposta', quem: '', comentario: '', hora: null })
      continue
    }
    for (const r of [...daOcorrencia].sort((a, b) => b.hora.localeCompare(a.hora))) {
      linhas.push({ data: d, situacao: r.feito ? 'Feito' : 'Não feito', quem: r.quemNome, comentario: r.comentario ?? '', hora: r.hora })
    }
  }
  return linhas
}
