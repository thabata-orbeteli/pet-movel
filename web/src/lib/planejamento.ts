// Planejamento do dia: regras puras (sem banco) usadas pela tela /admin.
import { fechaEmpresa } from './capacidade'
import { chaveParada, type TipoCondominio } from './condominio'
import type { Abrangencia } from './feriados'
import { normalizar } from './formatos'
import type { Porte } from './pets'
import type { Funcao } from './prestadores'
import { opcaoAviso } from './avisosVan'
import { oResponsavel } from './empresa'

export type Situacao = 'agendado' | 'em_andamento' | 'finalizado' | 'cancelado'
export type Origem = 'projetado' | 'manual' | 'encaixe'
export type Frequencia = 'semanal' | 'quinzenal' | 'mensal'

export type CondominioDia = { id: string; nome: string; bairro: string | null; cidade: string | null; tipo?: TipoCondominio; complexo?: string | null }
export type ClienteDia = {
  id: string
  nome: string
  torre: string | null
  apto: string | null
  rua: string | null
  numero: string | null
  bairro: string | null
  cidade: string | null
  restricao_horario: string | null
  /** U20: endereço comercial */
  empresa_nome?: string | null
  condominio: CondominioDia | null
}
export type ItemDia = {
  id: string
  origem: 'agendado' | 'a_mais'
  pet: { id: string; nome: string; porte: string | null; raca?: { porte_padrao: Porte | null } | null }
  servico: { id: string; nome: string }
  /** confirmado na finalização (nulo = ainda não); só a tela do Carlos lê */
  feito?: boolean | null
  /** pet marcado G na finalização */
  g?: boolean
}
export type AtendimentoDia = {
  id: string
  data: string
  van_id: string
  ordem: number
  situacao: Situacao
  janela_inicio: string | null
  janela_fim: string | null
  origem: Origem
  alterado_manualmente: boolean
  /** dia em que a agenda fixa caiu (não muda quando o dia é mudado); nulo fora da agenda fixa */
  data_projetada?: string | null
  /** Tata 20/12: semanal adiantado (tirou pets do dia fixo da semana): card laranja com etiqueta "semanal" */
  adiantou_semanal?: boolean
  motivo_cancelamento?: string | null
  /** Thábata 23/12: false = saiu da agenda antes do dia (planejamento, não é cancelado); nulo = não está cancelado */
  cancelado_no_dia?: boolean | null
  hora_no_local: string | null
  hora_iniciado: string | null
  hora_finalizado: string | null
  hora_entregue: string | null
  /** a van terminou a parada anterior (preenchido pelo servidor) */
  hora_a_caminho?: string | null
  alerta_motivo: string | null
  alerta_em: string | null
  /** U119: o Carlos já respondeu este aviso (pedido novo da van volta a nulo) */
  alerta_respondido_em?: string | null
  /** U48: a van avisou "pode mandar descer" */
  mandar_descer_em?: string | null
  recado_equipe: string | null
  /** a equipe apertou "Problema" na finalização */
  recado_problema?: boolean
  /** Tata 19/12: resposta do Carlos ao Suporte (a última) */
  resposta_suporte?: string | null
  resposta_suporte_em?: string | null
  /** 19/12: fotos do recado da equipe (caminhos no bucket "atendimentos") */
  fotos?: { foto: string; observacao_id?: string | null }[]
  /** U119: observações da equipe neste atendimento, uma por envio */
  observacoes?: { id: string; origem: string; texto: string; hora: string }[]
  conflito_conferir: boolean
  frequencia: Frequencia | null
  /** Tata 20/12: veio de um pedido da aba Pendências (encaixe do pedido) */
  doPedido?: boolean
  /** Tata 20/12: o cliente é mensal sem dia fixo (cadastro ativo) */
  mensalSemDia?: boolean
  /** U64: endereço do dia (nulos = o do cadastro); `cliente` já vem com o endereço do dia */
  endereco_id?: string | null
  endereco_avulso?: string | null
  /** observação do Carlos só deste dia */
  observacao_dia?: string | null
  /** nome do lugar quando não é o endereço do cadastro ("Creche") */
  local?: string | null
  cliente: ClienteDia
  itens: ItemDia[]
}
/** `limite_pets`: limite de pets da van aceito em Cadastros (U90); vazio = o da empresa */
export type Van = { id: string; nome: string; limite_pets?: number | null }
export type EscalaDia = { id: string; van_id: string; prestador_id: string; funcao: Funcao; confirmado_em: string | null }
export type PrestadorDia = { id: string; nome: string; funcao: Funcao; funcoes?: Funcao[] | null }
export type DisponibilidadeDia = { prestador_id: string; vem: boolean; comentario: string | null }
export type FeriadoDia = { id: string; nome: string; abrangencia: Abrangencia; cidade: string | null; meio_expediente?: boolean; /** feriado nacional ou estadual: vai trabalhar? nulo = ainda não disse */ trabalha?: boolean | null }

/** Lugar na escala: o motorista ou a pessoa de banho e tosa (banhista ou tosador). */
export type Papel = 'motorista' | 'banho'
export const papelDaFuncao = (f: Funcao): Papel => (f === 'motorista' ? 'motorista' : 'banho')

// ---------------------------------------------------------------- datas

const DIAS = ['Domingo', 'Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado']
const MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro']

function utc(iso: string): Date {
  const [a, m, d] = iso.split('-').map(Number)
  return new Date(Date.UTC(a, m - 1, d))
}

/** "Terça, 1 de dezembro". */
export function tituloDia(iso: string): string {
  const d = utc(iso)
  return `${DIAS[d.getUTCDay()]}, ${d.getUTCDate()} de ${MESES[d.getUTCMonth()]}`
}

/** Soma dias a uma data AAAA-MM-DD. */
export function somarDias(iso: string, n: number): string {
  const d = utc(iso)
  d.setUTCDate(d.getUTCDate() + n)
  return d.toISOString().slice(0, 10)
}

/**
 * Letra da semana do ciclo (A–D), igual a `semana_ciclo` do banco:
 * a semana (de segunda) de 30/11/2026 é D.
 */
export function semanaCiclo(iso: string): 'A' | 'B' | 'C' | 'D' {
  const d = utc(iso)
  // Tata 20/12: domingo (sem trabalho) já mostra a letra da semana que começa na segunda seguinte
  if (d.getUTCDay() === 0) d.setUTCDate(d.getUTCDate() + 1)
  const segunda = d.getTime() - ((d.getUTCDay() + 6) % 7) * 86_400_000
  const semanas = Math.round((segunda - Date.UTC(2026, 10, 30)) / (7 * 86_400_000))
  return (['A', 'B', 'C', 'D'] as const)[(((semanas + 3) % 4) + 4) % 4]
}

/** "09:00:00" → "9h"; "09:30:00" → "9h30". */
export function formatarHora(hora: string): string {
  const [h, m] = hora.split(':')
  return `${Number(h)}h${m === '00' ? '' : m}`
}

/** "9h–10h", ou null sem janela. */
export function formatarJanela(inicio: string | null, fim: string | null): string | null {
  if (!inicio || !fim) return null
  return `${formatarHora(inicio)}–${formatarHora(fim)}`
}

/** Horários da janela: 8h a 17h em meias horas ("08:00", "08:30", …, "17:00"). */
export const HORARIOS_JANELA: string[] = Array.from({ length: 19 }, (_, i) => {
  const min = 8 * 60 + i * 30
  return `${String(Math.floor(min / 60)).padStart(2, '0')}:${min % 60 === 0 ? '00' : '30'}`
})

/** Valida a janela do avulso. Devolve a mensagem, ou null. */
export function validarJanela(inicio: string | null, fim: string | null): string | null {
  if (!inicio && !fim) return null
  if (!inicio || !fim) return 'Escolha o início e o fim da janela, ou deixe as duas em branco.'
  if (fim <= inicio) return 'O fim da janela precisa ser depois do início.'
  return null
}

/** Hora local "9:40" de um timestamp. */
export function horaCurta(ts: string): string {
  const d = new Date(ts)
  return `${d.getHours()}:${String(d.getMinutes()).padStart(2, '0')}`
}

// ---------------------------------------------------------------- cliente e local

/** "Swiss Park L 622 · Priscila" (condomínio, torre e apto) ou "Vila Assunção · Márcia" (casa: bairro, ou rua). */
export function descreverCliente(c: ClienteDia): string {
  if (c.condominio) {
    const lugar = [c.condominio.nome, c.torre, c.apto].filter(Boolean).join(' ')
    return `${lugar} · ${c.nome}`
  }
  const rua = c.rua ? [c.rua, c.numero].filter(Boolean).join(', ') : null
  const lugar = c.empresa_nome || c.bairro || rua
  return lugar ? `${lugar} · ${c.nome}` : c.nome
}

/** Cidade da parada: a do condomínio, ou a do cliente (casa). */
export function cidadeDoAtendimento(a: { cliente: Pick<ClienteDia, 'cidade' | 'condominio'> }): string | null {
  return a.cliente.condominio?.cidade ?? a.cliente.cidade ?? null
}

/** Um grupo por pet, na ordem em que aparecem: rótulo "Thor (P)" e os serviços. */
export function gruposItens(itens: ItemDia[]): { petId: string; rotulo: string; servicos: string }[] {
  const porPet = new Map<string, { rotulo: string; servicos: string[] }>()
  // Tata 30/12: serviço trocado na finalização (ex.: banho virou tosa) não aparece como "não feito";
  // o "(não feito)" fica só no pet em que nada foi feito
  const petsFeitos = new Set(itens.filter((i) => i.feito !== false).map((i) => i.pet.id))
  for (const i of itens) {
    if (i.feito === false && petsFeitos.has(i.pet.id)) continue
    const g = porPet.get(i.pet.id) ?? { rotulo: i.pet.porte ? `${i.pet.nome} (${i.pet.porte})` : i.pet.nome, servicos: [] }
    // Thábata 18/12: o que foi desmarcado na finalização aparece como "não feito" (e não conta nos totais)
    g.servicos.push(i.feito === false ? `${i.servico.nome} (não feito)` : i.origem === 'a_mais' ? `${i.servico.nome} (a mais)` : i.servico.nome)
    porPet.set(i.pet.id, g)
  }
  return [...porPet.entries()].map(([petId, g]) => ({ petId, rotulo: g.rotulo, servicos: g.servicos.join(', ') }))
}

/** "Thor (P): Banho, Tosa da raça · Lulu (P): Banho" — um grupo por pet, na ordem em que aparecem. */
export function descreverItens(itens: ItemDia[]): string {
  return gruposItens(itens).map((g) => `${g.rotulo}: ${g.servicos}`).join(' · ')
}

// ---------------------------------------------------------------- listas por van

const porOrdem = (a: AtendimentoDia, b: AtendimentoDia) => a.ordem - b.ordem || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0)

/** Ordem do banco (ordem, id), como `mover_atendimento` vê a lista. */
export function ordemDoBanco(lista: AtendimentoDia[]): AtendimentoDia[] {
  return [...lista].sort(porOrdem)
}

/** Lista que aparece na coluna: os ativos em ordem, depois os cancelados (riscados no fim). */
export function ordemNaTela(lista: AtendimentoDia[]): AtendimentoDia[] {
  const o = ordemDoBanco(lista)
  return [...o.filter((a) => a.situacao !== 'cancelado'), ...o.filter((a) => a.situacao === 'cancelado')]
}

/** Um grupo por van ativa (na ordem das vans), com os atendimentos na ordem da tela. */
export function agruparPorVan(vans: Van[], atendimentos: AtendimentoDia[]): { van: Van; atendimentos: AtendimentoDia[] }[] {
  return vans.map((van) => ({ van, atendimentos: ordemNaTela(atendimentos.filter((a) => a.van_id === van.id)) }))
}

/**
 * Paradas: atendimentos seguidos (não cancelados) da mesma van no mesmo condomínio de prédios formam uma parada.
 * Casas e clientes de condomínio de casas não se agrupam. Devolve, por id de atendimento, o número da parada (1, 2, …).
 */
export function numerarParadas(listaDaVan: AtendimentoDia[]): Map<string, number> {
  const numeros = new Map<string, number>()
  let n = 0
  let condAnterior: string | null = null
  for (const a of ordemNaTela(listaDaVan)) {
    if (a.situacao === 'cancelado') continue
    const cond = chaveParada(a.cliente.condominio)
    if (!cond || cond !== condAnterior) n++
    numeros.set(a.id, n)
    condAnterior = cond
  }
  return numeros
}

/** Total de pets (distintos) da van no dia, sem os cancelados. */
/**
 * Item que entra na contagem de pets: agendado (ainda não finalizado) ou feito. O que foi desmarcado na
 * finalização (`feito = false`) não conta (Thábata 18/12: o João tem 3 cães, mas às vezes só 1 ou 2 são feitos).
 */
export function contaComoFeito(i: { feito?: boolean | null }): boolean {
  return i.feito !== false
}

export function totalPets(listaDaVan: AtendimentoDia[]): number {
  const pets = new Set<string>()
  for (const a of listaDaVan) if (a.situacao !== 'cancelado') for (const i of a.itens) if (contaComoFeito(i)) pets.add(i.pet.id)
  return pets.size
}

/**
 * Posição para `mover_atendimento` (1 = primeiro na lista do banco da van de destino, sem o movido)
 * a partir da posição na tela (1 = primeiro ativo). Os cancelados podem estar no meio da ordem do
 * banco, mas a tela os mostra no fim: o movido entra logo antes do ativo que hoje está na posição.
 */
export function posicaoNoBanco(listaDestino: AtendimentoDia[], idMovido: string, posicaoNaTela: number): number {
  const banco = ordemDoBanco(listaDestino).filter((a) => a.id !== idMovido)
  const ativos = banco.filter((a) => a.situacao !== 'cancelado')
  if (ativos.length === 0) return 1
  if (posicaoNaTela <= ativos.length) return banco.indexOf(ativos[Math.max(posicaoNaTela, 1) - 1]) + 1
  return banco.indexOf(ativos[ativos.length - 1]) + 2
}

/** Aplica o movimento na lista local (antes da resposta do banco), renumerando origem e destino. */
export function moverLocal(atendimentos: AtendimentoDia[], idMovido: string, vanDestino: string, posicaoBanco: number): AtendimentoDia[] {
  const movido = atendimentos.find((a) => a.id === idMovido)
  if (!movido) return atendimentos
  const novaOrdem = new Map<string, { van: string; ordem: number }>()
  if (movido.van_id !== vanDestino) {
    ordemDoBanco(atendimentos.filter((a) => a.van_id === movido.van_id && a.id !== idMovido)).forEach((a, i) =>
      novaOrdem.set(a.id, { van: a.van_id, ordem: i + 1 }),
    )
  }
  const destino = ordemDoBanco(atendimentos.filter((a) => a.van_id === vanDestino && a.id !== idMovido))
  const p = Math.max(1, Math.min(posicaoBanco, destino.length + 1))
  destino.splice(p - 1, 0, movido)
  destino.forEach((a, i) => novaOrdem.set(a.id, { van: vanDestino, ordem: i + 1 }))
  return atendimentos.map((a) => {
    const n = novaOrdem.get(a.id)
    return n ? { ...a, van_id: n.van, ordem: n.ordem } : a
  })
}

// ---------------------------------------------------------------- andamento e alerta

export type Andamento = 'agendado' | 'a_caminho' | 'no_local' | 'iniciado' | 'finalizado' | 'entregue' | 'cancelado'

export const ROTULO_ANDAMENTO: Record<Andamento, string> = {
  agendado: 'agendado',
  a_caminho: 'a caminho',
  no_local: 'no local',
  iniciado: 'iniciado',
  finalizado: 'finalizado',
  entregue: 'entregue',
  cancelado: 'cancelado',
}

/** Andamento do card a partir da situação e dos toques da van; `hora` é a do último toque. */
export function andamento(a: AtendimentoDia): { etapa: Andamento; hora: string | null } {
  if (a.situacao === 'cancelado') return { etapa: 'cancelado', hora: null }
  if (a.hora_entregue) return { etapa: 'entregue', hora: a.hora_entregue }
  // finalizado sem "No local" nem "Iniciado" = lançado pelo Carlos depois (fora do horário): sem a hora (Thábata 16/12)
  if (a.hora_finalizado) return { etapa: 'finalizado', hora: a.hora_iniciado || a.hora_no_local ? a.hora_finalizado : null }
  if (a.hora_iniciado) return { etapa: 'iniciado', hora: a.hora_iniciado }
  if (a.hora_no_local) return { etapa: 'no_local', hora: a.hora_no_local }
  if (a.hora_a_caminho) return { etapa: 'a_caminho', hora: a.hora_a_caminho }
  return { etapa: 'agendado', hora: null }
}

/** Depois disto (minutos desde o "Cliente demorando") o alerta por tempo some. */
export const ALERTA_MAXIMO_MIN = 120

const toques = (a: AtendimentoDia) => [a.hora_no_local, a.hora_iniciado, a.hora_finalizado, a.hora_entregue]

/**
 * Card em alerta: `alerta_em` preenchido, sem resposta do Carlos e nenhum toque depois dele, nem neste atendimento nem em
 * outro da mesma van no dia (o alerta some quando a van toca o próximo atendimento).
 */
export function emAlerta(a: AtendimentoDia, listaDaVan: AtendimentoDia[]): boolean {
  if (!a.alerta_em || a.alerta_respondido_em || a.situacao === 'cancelado') return false
  const limite = new Date(a.alerta_em).getTime()
  // U119: a van chama o próximo cliente enquanto termina outro; só um toque neste atendimento encerra o pedido
  if (a.alerta_motivo === opcaoAviso('chamar_cliente').rotulo) return !toques(a).some((t) => t && new Date(t).getTime() > limite)
  const lista = listaDaVan.some((x) => x.id === a.id) ? listaDaVan : [...listaDaVan, a]
  return !lista.some((x) => toques(x).some((t) => t && new Date(t).getTime() > limite))
}

/** Motivos do "Ajuda" da van (e do antigo Suporte) que são espera pelo cliente: contam o tempo do "Alerta de espera" (Cadastros). */
export const MOTIVOS_DEMORA = [opcaoAviso('chamar_cliente').rotulo, 'Cliente demorando', 'Cliente não trouxe o pet', 'Cliente não veio buscar']

/**
 * Tata 19/12: o "Alerta de espera" passou a contar a partir do toque "Cliente demorando" no Suporte da van
 * (antes contava de "No local" até "Iniciado", que a van não usa mais). Devolve há quantos minutos a equipe
 * está esperando quando passou do tempo configurado (e ainda não seguiu para outro toque), ou null.
 */
export function demoraPassou(a: AtendimentoDia, listaDaVan: AtendimentoDia[], minutos: number, agora: number): number | null {
  if (!a.alerta_em || !MOTIVOS_DEMORA.includes(a.alerta_motivo ?? '') || !emAlerta(a, listaDaVan)) return null
  const passou = Math.floor((agora - new Date(a.alerta_em).getTime()) / 60_000)
  // PROVISÓRIA (D-052): o alerta por tempo some 2 h depois do toque
  if (passou < minutos || passou >= ALERTA_MAXIMO_MIN) return null
  return passou
}

/**
 * Motivo do alerta do card (nulo = sem alerta). Acende na hora quando a equipe toca o Suporte da van
 * ("Avisar o Carlos", ex.: "Cliente demorando"), com o motivo dela; se for espera pelo cliente e passar dos
 * `minutos` do "Alerta de espera", o texto mostra há quanto tempo ("Cliente demorando há 12 min") e o aviso de
 * suporte toca de novo. Some quando a van toca qualquer outro atendimento depois. Só no dia de hoje (em Brasília).
 * Calculado na tela (não gravado), com o relógio `agora`.
 */
export function motivoAlerta(a: AtendimentoDia, listaDaVan: AtendimentoDia[], minutos: number, agora: number): string | null {
  if (a.situacao === 'cancelado' || a.hora_entregue) return null
  // só no dia de hoje (dia passado abre sem alertas)
  if (a.data !== new Date(agora).toLocaleDateString('en-CA', { timeZone: 'America/Sao_Paulo' })) return null
  if (!emAlerta(a, listaDaVan)) return null
  const motivo = a.alerta_motivo ?? `a equipe pediu para avisar ${oResponsavel()}`
  const passou = demoraPassou(a, listaDaVan, minutos, agora)
  return passou === null ? motivo : `${motivo} há ${passou} min`
}

// ---------------------------------------------------------------- dia sem trabalho

const DIAS_ISO = ['', 'segunda-feira', 'terça-feira', 'quarta-feira', 'quinta-feira', 'sexta-feira', 'sábado', 'domingo']

/**
 * Thábata 19/12: dia em que a empresa não trabalha (dia da semana desmarcado em Configurações › Empresa ou folga da
 * empresa "Sem expediente"). Devolve o motivo, igual ao do banco (priv.dia_sem_trabalho), ou null.
 * Feriado nacional/estadual só entra quando o Carlos disse que não vai trabalhar (Thábata 23/12).
 */
export function diaSemTrabalho(data: string, diasTrabalho: number[] | undefined, feriados: FeriadoDia[]): string | null {
  const folga = feriados.filter(fechaEmpresa).map((f) => f.nome).sort()[0]
  if (folga) return folga
  const iso = new Date(`${data}T12:00:00Z`).getUTCDay() || 7
  return (diasTrabalho ?? [1, 2, 3, 4, 5, 6]).includes(iso) ? null : DIAS_ISO[iso]
}

// ---------------------------------------------------------------- avisos do dia

export type Aviso = { chave: string; tipo: 'feriado' | 'nao_vem' | 'escala'; texto: string }

type EntradaAvisos = {
  vans: Van[]
  atendimentos: AtendimentoDia[]
  escala: EscalaDia[]
  prestadores: PrestadorDia[]
  disponibilidade: DisponibilidadeDia[]
  feriados: FeriadoDia[]
}

const ABRANGENCIA: Record<Exclude<Abrangencia, 'empresa'>, string> = { nacional: 'nacional', estadual: 'estadual', municipal: 'municipal' }

/**
 * Avisos de feriado do dia (U58: também na visão da semana). Empresa: "Sem/Meio expediente"; nacional e estadual
 * sempre; municipal só quando há parada não cancelada na cidade.
 */
export function avisosFeriado(
  feriados: FeriadoDia[],
  atendimentos: (Pick<AtendimentoDia, 'van_id' | 'situacao'> & { cliente: Pick<ClienteDia, 'cidade' | 'condominio'> })[],
  vans: Van[],
): Aviso[] {
  const avisos: Aviso[] = []
  const ativos = atendimentos.filter((a) => a.situacao !== 'cancelado')
  for (const f of feriados) {
    if (f.abrangencia === 'empresa') {
      const tipo = f.meio_expediente ? 'Meio expediente' : 'Sem expediente'
      avisos.push({ chave: `feriado-${f.id}`, tipo: 'feriado', texto: `${tipo}: ${f.nome}.` })
      continue
    }
    if (f.abrangencia !== 'municipal') {
      avisos.push({ chave: `feriado-${f.id}`, tipo: 'feriado', texto: `Feriado ${ABRANGENCIA[f.abrangencia]}: ${f.nome}.${f.trabalha === false ? ' Não vai ter expediente.' : f.trabalha ? ' Vai ter expediente.' : ''}` })
      continue
    }
    const cidade = normalizar(f.cidade ?? '')
    const comParada = [...new Set(ativos.filter((a) => normalizar(cidadeDoAtendimento(a) ?? '') === cidade).map((a) => a.van_id))]
    if (cidade && comParada.length) {
      const quais = vans.filter((v) => comParada.includes(v.id)).map((v) => v.nome).join(', ')
      avisos.push({
        chave: `feriado-${f.id}`,
        tipo: 'feriado',
        texto: `Feriado em ${f.cidade}: ${f.nome}. Tem parada lá (${quais}).`,
      })
    }
  }

  return avisos
}

/**
 * Avisos da faixa do topo:
 * - feriado nacional ou estadual: sempre;
 * - feriado municipal: só se alguma van tem parada (não cancelada) naquela cidade (sem acento/maiúsculas);
 * - pessoa escalada que marcou "não vem" no dia;
 * - van com atendimentos e sem motorista ou sem pessoa de banho e tosa.
 */
export function avisosDoDia(e: EntradaAvisos): Aviso[] {
  const avisos: Aviso[] = []
  const ativos = e.atendimentos.filter((a) => a.situacao !== 'cancelado')
  const nomeVan = (id: string) => e.vans.find((v) => v.id === id)?.nome ?? 'Van'

  avisos.push(...avisosFeriado(e.feriados, ativos, e.vans))

  for (const s of e.escala) {
    const d = e.disponibilidade.find((x) => x.prestador_id === s.prestador_id)
    if (d && !d.vem) {
      const nome = e.prestadores.find((p) => p.id === s.prestador_id)?.nome ?? 'Alguém'
      avisos.push({
        chave: `naovem-${s.id}`,
        tipo: 'nao_vem',
        texto: `${nome} está na escala da ${nomeVan(s.van_id)}, mas marcou que não vem${d.comentario ? ` (${d.comentario})` : ''}.`,
      })
    }
  }

  for (const v of e.vans) {
    if (!ativos.some((a) => a.van_id === v.id)) continue
    const daVan = e.escala.filter((s) => s.van_id === v.id)
    const falta = [
      !daVan.some((s) => papelDaFuncao(s.funcao) === 'motorista') && 'motorista',
      !daVan.some((s) => papelDaFuncao(s.funcao) === 'banho') && 'profissional',
    ].filter(Boolean)
    if (falta.length) avisos.push({ chave: `escala-${v.id}`, tipo: 'escala', texto: `${v.nome} está sem ${falta.join(' e sem ')}.` })
  }
  return avisos
}

/** Onde o cliente mora, para a lista suspensa: "Condomínio · torre apto · bairro", ou o bairro, ou "Casa". */
/** Local do cliente e os pets, para a lista de escolher cliente (Thábata 16/12: busca também pelo pet). */
/**
 * Texto que aparece embaixo do nome nas listas de cliente e que a busca também olha (Tata 20/12: "todos os lugares que
 * buscam cliente pesquisam por nome, endereço e nome do pet"): condomínio, torre/apto, bairro, rua e número, pets.
 */
export function detalheCliente(c: Parameters<typeof localDoCliente>[0] & {
  pets?: { nome: string }[] | null
  rua?: string | null
  numero?: string | null
}): string {
  const pets = (c.pets ?? []).map((p) => p.nome).join(', ')
  const rua = [c.rua, c.numero].filter(Boolean).join(', ')
  return [localDoCliente(c), rua, pets && `Pets: ${pets}`].filter(Boolean).join(' · ')
}

export function localDoCliente(c: {
  torre: string | null
  apto: string | null
  bairro: string | null
  condominio: { nome: string; bairro: string | null } | null
}): string {
  if (c.condominio) return [c.condominio.nome, [c.torre, c.apto].filter(Boolean).join(' '), c.condominio.bairro].filter(Boolean).join(' · ')
  return c.bairro ?? 'Casa'
}


// ---------------------------------------------------------------- cor do card (Tata 20/12)

export type TipoCard = 'semanal' | 'quinzenal' | 'mensal' | 'mensal_sem_dia' | 'pendencia' | 'avulso' | 'adiantado'

/**
 * De onde vem o card, para a cor na Agenda (visão do Carlos): agenda fixa semanal (verde), quinzenal (azul),
 * mensal sem dia fixo puxado das Pendências (roxo claro), pedido das Pendências e avulso (amarelo). Avulso é amarelo
 * mesmo quando o cliente é mensal sem dia fixo (Tata 23/12); só o que adianta o dia fixo fica laranja.
 */
export function tipoDoCard(a: Pick<AtendimentoDia, 'frequencia' | 'origem' | 'doPedido' | 'mensalSemDia' | 'adiantou_semanal'>): TipoCard {
  if (a.frequencia) return a.frequencia
  if (a.adiantou_semanal) return 'adiantado'
  if (a.origem === 'manual') return a.doPedido ? 'pendencia' : 'avulso'
  if (a.mensalSemDia) return 'mensal_sem_dia'
  if (a.doPedido || a.origem === 'encaixe') return 'pendencia'
  return 'avulso'
}

/** Tata 20/12: card da agenda fixa puxado para outro dia (ex.: de terça para segunda) fica laranja (era amarelo). */
export function mudouDeDia(a: Pick<AtendimentoDia, 'frequencia' | 'data' | 'data_projetada'>): boolean {
  return a.frequencia != null && a.data_projetada != null && a.data_projetada !== a.data
}

export const ROTULO_TIPO_CARD: Record<TipoCard, string> = {
  semanal: 'semanal', quinzenal: 'quinzenal', mensal: 'mensal', mensal_sem_dia: 'mensal sem dia fixo',
  pendencia: 'pendência', avulso: 'avulso', adiantado: 'adiantado',
}
