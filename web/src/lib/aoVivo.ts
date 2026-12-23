/**
 * U117 · "Ao vivo" do Painel: a linha do tempo de cada van, um quadradinho por cliente (endereço · nome,
 * como no card da Agenda; Thábata 23/12), e o atraso contra o previsto.
 *
 * O sistema não guarda horário marcado: o previsto sai da ordem do dia. Começa no primeiro toque da van (ou na janela
 * do primeiro cliente) e soma o tempo de cada serviço (Configurações › Empresa) mais o deslocamento entre paradas; ninguém começa antes
 * da janela combinada. O almoço marcado no ponto não conta como atraso.
 */
import { chaveParada } from './condominio'
import { contaComoFeito, descreverCliente, type AtendimentoDia, type Van } from './planejamento'

/** Entre uma parada e outra, quando a van ainda não ensinou o tempo real. */
export const DESLOCAMENTO_PADRAO = 15
/** Serviços sem tempo cadastrado contam como um banho. */
const PET_PADRAO = 40
/** Diferença menor que isso é "no horário". */
const TOLERANCIA = 15
/** Finalizado há mais que isso, sem o toque "Entregue": a van esqueceu de tocar. */
const ESQUECEU_ENTREGAR = 30

const MIN = 60_000

export type EstadoParada = 'entregue' | 'agora' | 'falta'
/** `pets`: quantos pets do cliente; `servicos`: "Rex: Banho; Mel: Tosa" */
export type ParadaAoVivo = { chave: string; cliente: string; tosa: boolean; pets: number; servicos: string; estado: EstadoParada; detalhe: string }
export type Selo = { texto: string; cor: 'verde' | 'laranja' | 'neutro' }
/** `entregues` e `total` contam pets */
export type VanAoVivo = { vanId: string; nome: string; entregues: number; total: number; paradas: ParadaAoVivo[]; selo: Selo }
export type Almoco = { van_id: string | null; saida_almoco: string | null; volta_almoco: string | null }
export type ServicoTempo = { id: string; tempo_min: number | null; peso_capacidade?: number | string | null }

/** "13h05", "14h" (horário de Brasília) */
export function horaH(ms: number): string {
  const [h, m] = new Date(ms).toLocaleTimeString('pt-BR', { timeZone: 'America/Sao_Paulo', hour: '2-digit', minute: '2-digit', hour12: false }).split(':')
  return `${Number(h)}h${m === '00' ? '' : m}`
}

/** "35 min", "1h20" */
export function duracao(min: number): string {
  const m = Math.round(min)
  return m < 60 ? `${m} min` : `${Math.floor(m / 60)}h${m % 60 ? String(m % 60).padStart(2, '0') : ''}`
}

const ms = (x: string | null | undefined) => (x ? new Date(x).getTime() : null)
const inicioReal = (a: AtendimentoDia) => ms(a.hora_no_local) ?? ms(a.hora_iniciado) ?? ms(a.hora_finalizado)

function petsDo(a: AtendimentoDia) {
  const pets = new Map<string, { nome: string; servicos: AtendimentoDia['itens'][number]['servico'][] }>()
  for (const i of a.itens) {
    if (!contaComoFeito(i)) continue
    const p = pets.get(i.pet.id) ?? { nome: i.pet.nome, servicos: [] }
    p.servicos.push(i.servico)
    pets.set(i.pet.id, p)
  }
  return pets
}

export function montarAoVivo(args: {
  data: string
  vans: Van[]
  atendimentos: AtendimentoDia[]
  servicos: ServicoTempo[]
  almocos?: Almoco[]
  deslocamento?: number | null
  /** agora, em milissegundos */
  agora: number
}): VanAoVivo[] {
  const { agora } = args
  const desl = args.deslocamento ?? DESLOCAMENTO_PADRAO
  const servico = new Map(args.servicos.map((s) => [s.id, s]))
  const saida: VanAoVivo[] = []

  for (const van of args.vans) {
    const daVan = args.atendimentos.filter((a) => a.van_id === van.id && a.situacao !== 'cancelado')
    if (!daVan.length) continue
    // quem a van já tocou vem na ordem real; o resto, na ordem do dia
    const porOrdem = (a: AtendimentoDia, b: AtendimentoDia) => a.ordem - b.ordem || a.id.localeCompare(b.id)
    const comecou = (a: AtendimentoDia) => a.situacao !== 'agendado' || inicioReal(a) != null
    const tocados = daVan.filter(comecou).sort((a, b) => (inicioReal(a) ?? 0) - (inicioReal(b) ?? 0) || porOrdem(a, b))
    const faltam = daVan.filter((a) => !comecou(a)).sort(porOrdem)
    const seq = [...tocados, ...faltam]

    const minutosDe = (a: AtendimentoDia) => [...petsDo(a).values()].reduce((s, p) =>
      s + (p.servicos.reduce((t, x) => t + (Number(servico.get(x.id)?.tempo_min) || 0), 0) || PET_PADRAO), 0)
    const trecho = (i: number) => {
      const a = chaveParada(seq[i - 1]?.cliente.condominio)
      return a && a === chaveParada(seq[i].cliente.condominio) ? 0 : desl * MIN
    }
    const janela = (a: AtendimentoDia) => (a.janela_inicio ? new Date(`${args.data}T${a.janela_inicio.slice(0, 5)}:00-03:00`).getTime() : null)

    // previsto pela ordem do dia
    const base = janela(seq[0]) ?? inicioReal(seq[0]) ?? new Date(`${args.data}T08:00:00-03:00`).getTime()
    const previsto: { ini: number; fim: number }[] = []
    seq.forEach((a, i) => {
      const ini = i === 0 ? base : Math.max(previsto[i - 1].fim + trecho(i), janela(a) ?? 0)
      previsto.push({ ini, fim: ini + minutosDe(a) * MIN })
    })

    // a hora provável de quem falta parte de onde a van está agora
    const k = tocados.length - 1
    const ultimo = k >= 0 ? tocados[k] : null
    const provavel = new Map<string, number>()
    let livre = ultimo == null ? Math.max(agora, base)
      : ultimo.situacao === 'finalizado' ? (ms(ultimo.hora_finalizado) ?? agora)
        : Math.max(agora, (inicioReal(ultimo) ?? agora) + minutosDe(ultimo) * MIN)
    for (let i = k + 1; i < seq.length; i++) {
      const ini = Math.max(i === 0 ? livre : livre + trecho(i), janela(seq[i]) ?? 0, agora)
      provavel.set(seq[i].id, ini)
      livre = ini + minutosDe(seq[i]) * MIN
    }

    const paradas: ParadaAoVivo[] = []
    seq.forEach((a, i) => {
      const fim = ms(a.hora_finalizado)
      let estado: EstadoParada = 'falta'
      let detalhe = ''
      if (a.situacao === 'finalizado') {
        const entregue = ms(a.hora_entregue)
        const passou = entregue != null || i < k || fim == null || agora - fim > ESQUECEU_ENTREGAR * MIN
        estado = passou ? 'entregue' : 'agora'
        const hora = entregue ?? fim
        detalhe = hora == null ? 'feito' : passou ? horaH(hora) : `finalizado ${horaH(hora)}`
      } else if (i <= k) {
        estado = 'agora'
        const ini = ms(a.hora_iniciado)
        const local = ms(a.hora_no_local)
        detalhe = ini != null ? `iniciado ${horaH(ini)}` : local != null ? `no local ${horaH(local)}` : 'em andamento'
      } else {
        detalhe = horaH(provavel.get(a.id)!)
      }
      const pets = [...petsDo(a).values()]
      if (pets.length) {
        paradas.push({
          chave: a.id, estado, detalhe, cliente: descreverCliente(a.cliente), pets: pets.length,
          tosa: pets.some((p) => p.servicos.some((s) => Number(servico.get(s.id)?.peso_capacidade) >= 1)),
          servicos: pets.map((p) => `${p.nome}: ${p.servicos.map((s) => s.nome).join(', ')}`).join('; '),
        })
      }
    })

    const contar = (l: ParadaAoVivo[]) => l.reduce((s, p) => s + p.pets, 0)
    const total = contar(paradas)
    const entregues = contar(paradas.filter((p) => p.estado === 'entregue'))
    saida.push({ vanId: van.id, nome: van.nome, paradas, entregues, total, selo: selo() })

    function selo(): Selo {
      if (!ultimo) return { texto: 'ainda não começou', cor: 'neutro' }
      if (entregues === total) return { texto: 'terminou', cor: 'verde' }
      const fim = ms(ultimo.hora_finalizado)
      let atraso: number
      if (ultimo.situacao === 'finalizado') {
        atraso = (fim ?? agora) - previsto[k].fim
        if (seq[k + 1]) atraso = Math.max(atraso, agora - previsto[k + 1].ini)
      } else {
        atraso = Math.max((inicioReal(ultimo) ?? agora) - previsto[k].ini, agora - previsto[k].fim)
      }
      const min = atraso / MIN - minutosAlmoco(args.almocos ?? [], van.id, inicioReal(tocados[0]), agora)
      if (min >= TOLERANCIA) return { texto: `${duracao(min)} atrasada`, cor: 'laranja' }
      if (min <= -TOLERANCIA) return { texto: `adiantada ${duracao(-min)}`, cor: 'verde' }
      return { texto: 'no horário', cor: 'verde' }
    }
  }
  return saida
}

/** Almoço já tirado (ou correndo) da equipe da van, depois que ela começou o dia: o maior entre as pessoas. */
function minutosAlmoco(almocos: Almoco[], vanId: string, comecou: number | null, agora: number): number {
  let maior = 0
  for (const a of almocos) {
    const de = ms(a.saida_almoco)
    if (a.van_id !== vanId || de == null || de > agora || (comecou != null && de < comecou)) continue
    maior = Math.max(maior, ((ms(a.volta_almoco) ?? agora) - de) / MIN)
  }
  return maior
}
