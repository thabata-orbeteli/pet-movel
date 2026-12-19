/**
 * Fila offline do app da van (T27).
 *
 * Cada ação (toque, finalização, confirmação da escala, caixa, ponto) ganha um id (uuid) e a hora do
 * celular no momento do toque, fica guardada no IndexedDB e só sai da fila quando o banco confirma.
 * O banco é idempotente pelo id: "repetido" também é entregue.
 *
 * - Envio em ordem (a primeira ação que ainda não pode ir segura as seguintes).
 * - Falha temporária (sem sinal, servidor fora, sessão a renovar): espera crescente e tenta de novo;
 *   volta a tentar na hora quando o sinal volta.
 * - Erro definitivo (regra do banco): a ação fica marcada com a mensagem em português, visível na tela,
 *   e as seguintes continuam. Nada é apagado sem confirmação do banco ou da equipe.
 * - Antes de reenviar, renova a sessão; sem sessão, as ações esperam (nunca se perdem).
 */
import { mensagemErro, type ErroBanco } from './erros'
import { supabase } from './supabase'
import { oResponsavel } from './empresa'

export type SituacaoAcao = 'a_enviar' | 'erro'

export type Acao = {
  id: string
  funcao: string
  args: Record<string, unknown>
  /** hora do celular no toque (ISO) */
  hora: string
  seq: number
  tentativas: number
  /** não reenviar antes deste instante (ms) */
  proximaEm: number
  situacao: SituacaoAcao
  /** login que criou a ação */
  usuario?: string
  /** erro definitivo, ou motivo de ainda não ter ido (com situação a_enviar) */
  erro?: string
}

export interface Armazem {
  todas(): Promise<Acao[]>
  gravar(a: Acao): Promise<void>
  /** grava só se a ação ainda existir (outra aba pode ter entregue e apagado) */
  atualizar(a: Acao): Promise<void>
  apagar(id: string): Promise<void>
}

/** `aviso`: algo que a equipe precisa saber mesmo com a ação entregue (ex.: 'foto_nao_enviada'). */
export type RespostaBanco = { data: unknown; error: ErroBanco; aviso?: string }
export type Enviar = (funcao: string, args: Record<string, unknown>) => Promise<RespostaBanco>

export type OpcoesFila = {
  armazem: Armazem
  enviar: Enviar
  /** renova o token antes de reenviar (`forcar` depois de o servidor recusar o token); false = sem sessão */
  renovarSessao: (forcar: boolean) => Promise<boolean>
  /** quem está logado agora; cada ação só é enviada com o login que a criou */
  usuarioAtual: () => Promise<string | null>
  agora?: () => number
  novoId?: () => string
  esperaBaseMs?: number
  esperaMaxMs?: number
  /** tempo máximo de uma chamada (sinal fraco pendura o fetch) */
  tempoLimiteMs?: number
}

// PGRST2xx: função/coluna não encontrada no esquema (app desatualizado): não adianta reenviar
const ERROS_DEFINITIVOS = /^(22|23|P0|42P|42883|PGRST2)/
const semPermissao = () => `Este celular está sem permissão para enviar. Fale com ${oResponsavel()} (a ação continua guardada).`

/** Erro que não adianta reenviar: regra do banco (22023, P0001), dado inválido, violação de restrição. */
export function erroDefinitivo(e: ErroBanco): boolean {
  if (!e || !e.code) return false // sem código = rede ou servidor fora
  if (e.code === '42501') return false // sem permissão: sessão a renovar ou login a reativar; espera
  return ERROS_DEFINITIVOS.test(e.code)
}

/** O servidor recusou o token: a próxima rodada renova a sessão mesmo que o relógio do celular diga que vale. */
function tokenRecusado(e: ErroBanco): boolean {
  return !!e && (e.code === '42501' || e.code === 'PGRST301' || e.code === 'PGRST303' || /jwt|401/i.test(e.message ?? ''))
}

/** Espera antes da próxima tentativa: base × 2^(tentativas-1), até o máximo. */
export function espera(tentativas: number, baseMs: number, maxMs: number): number {
  return Math.min(maxMs, baseMs * 2 ** Math.max(0, tentativas - 1))
}

class TempoEsgotado extends Error {
  constructor() { super('Tempo esgotado'); this.name = 'TypeError' } // conta como falha de rede
}

export class Fila {
  private readonly o: Required<OpcoesFila>
  private rodando: Promise<void> | null = null
  private novidade = false
  private ultimoSeq = 0
  private forcarRenovacao = false
  private ouvintes = new Set<(acoes: Acao[]) => void>()
  private entregas = new Set<(acao: Acao, resposta: unknown, aviso?: string) => void>()

  constructor(opcoes: OpcoesFila) {
    this.o = {
      agora: () => Date.now(),
      novoId: () => crypto.randomUUID(),
      esperaBaseMs: 2_000,
      esperaMaxMs: 5 * 60_000,
      tempoLimiteMs: 20_000,
      ...opcoes,
    }
  }

  /** Guarda a ação com id, hora do celular e login. `montar` recebe id e hora para compor os argumentos. */
  async adicionar(funcao: string, montar: (id: string, hora: string) => Record<string, unknown>): Promise<Acao> {
    const id = this.o.novoId()
    const agora = this.o.agora()
    const hora = new Date(agora).toISOString()
    const acao: Acao = {
      id, funcao, args: montar(id, hora), hora,
      seq: await this.proximoSeq(agora),
      usuario: (await this.o.usuarioAtual()) ?? undefined,
      tentativas: 0, proximaEm: 0, situacao: 'a_enviar',
    }
    await this.o.armazem.gravar(acao)
    await this.avisar()
    return acao
  }

  /** Ordem: hora do toque em microssegundos, sempre crescente nesta aba (toque duplo no mesmo ms). */
  private async proximoSeq(agora: number): Promise<number> {
    if (this.ultimoSeq === 0) {
      this.ultimoSeq = (await this.o.armazem.todas()).reduce((m, a) => Math.max(m, a.seq), 0)
    }
    this.ultimoSeq = Math.max(agora * 1000, this.ultimoSeq + 1)
    return this.ultimoSeq
  }

  async listar(): Promise<Acao[]> {
    return (await this.o.armazem.todas()).sort((a, b) => a.seq - b.seq || a.id.localeCompare(b.id))
  }

  /** Avisa a tela sempre que a fila muda. Devolve a função para parar de ouvir. */
  aoMudar(cb: (acoes: Acao[]) => void): () => void {
    this.ouvintes.add(cb)
    return () => this.ouvintes.delete(cb)
  }

  /** Avisa quando o banco confirmou uma ação, com a resposta (ex.: confirmar_escala devolve 'mudou'). */
  aoEntregar(cb: (acao: Acao, resposta: unknown, aviso?: string) => void): () => void {
    this.entregas.add(cb)
    return () => this.entregas.delete(cb)
  }

  /** Envia o que der, em ordem. Chamadas durante uma rodada fazem outra rodada logo depois. */
  processar(): Promise<void> {
    if (this.rodando) {
      this.novidade = true
      return this.rodando
    }
    this.rodando = (async () => {
      do {
        this.novidade = false
        await this.comTrava(() => this.rodada())
      } while (this.novidade)
    })().finally(() => { this.rodando = null })
    return this.rodando
  }

  /** O sinal voltou (ou o app voltou à tela): tenta já, sem esperar o tempo das falhas de rede. */
  async sinalVoltou(): Promise<void> {
    for (const a of await this.o.armazem.todas()) {
      if (a.situacao === 'a_enviar' && a.proximaEm > 0) await this.o.armazem.atualizar({ ...a, proximaEm: 0 })
    }
    await this.processar()
  }

  /** Erro definitivo: a equipe pede para tentar de novo (ex.: depois de o Carlos corrigir). */
  async tentarDeNovo(id: string): Promise<void> {
    const a = (await this.o.armazem.todas()).find((x) => x.id === id)
    if (!a) return
    await this.o.armazem.atualizar({ ...a, situacao: 'a_enviar', erro: undefined, tentativas: 0, proximaEm: 0 })
    await this.avisar()
  }

  /** Erro definitivo: a equipe desiste da ação (único jeito de apagar sem confirmação do banco). */
  async descartar(id: string): Promise<void> {
    const a = (await this.o.armazem.todas()).find((x) => x.id === id)
    if (!a || a.situacao !== 'erro') return
    await this.o.armazem.apagar(id)
    await this.avisar()
  }

  /** Duas abas/instâncias: uma rodada por vez no celular inteiro (Web Locks, quando existir). */
  private comTrava(fazer: () => Promise<void>): Promise<void> {
    const locks = typeof navigator !== 'undefined' ? navigator.locks : undefined
    if (!locks) return fazer()
    return locks.request('pet-movel-fila', { ifAvailable: true }, async (trava) => { if (trava) await fazer() })
  }

  private async enviarComLimite(a: Acao): Promise<RespostaBanco> {
    let t: ReturnType<typeof setTimeout> | undefined
    try {
      return await Promise.race([
        this.o.enviar(a.funcao, a.args),
        new Promise<never>((_, falha) => { t = setTimeout(() => falha(new TempoEsgotado()), this.o.tempoLimiteMs) }),
      ])
    } catch (e) {
      return { data: null, error: { name: (e as Error)?.name, message: (e as Error)?.message } }
    } finally {
      clearTimeout(t)
    }
  }

  private async rodada(): Promise<void> {
    let sessaoOk: boolean | null = null
    let usuario: string | null | undefined
    const agora = this.o.agora()
    for (const a of await this.listar()) {
      if (a.situacao === 'erro') continue
      if (usuario === undefined) usuario = await this.o.usuarioAtual()
      if (a.usuario && a.usuario !== usuario) continue // de outro login: espera aquele login voltar
      // espera maior que o máximo = relógio do celular mudou: vale como vencida
      if (a.proximaEm > agora && a.proximaEm - agora <= this.o.esperaMaxMs) break // segura as seguintes
      if (sessaoOk === null) {
        try { sessaoOk = await this.o.renovarSessao(this.forcarRenovacao) } catch { sessaoOk = false }
        this.forcarRenovacao = false
      }
      if (!sessaoOk) break

      const r = await this.enviarComLimite(a)
      if (!r.error) {
        await this.o.armazem.apagar(a.id) // aplicado, repetido ou conflito: o banco guardou
        for (const cb of this.entregas) cb(a, r.data, r.aviso)
      } else if (erroDefinitivo(r.error)) {
        await this.o.armazem.atualizar({ ...a, situacao: 'erro', erro: mensagemErro(r.error) })
      } else {
        if (tokenRecusado(r.error)) this.forcarRenovacao = true
        const tentativas = a.tentativas + 1
        await this.o.armazem.atualizar({
          ...a, tentativas,
          proximaEm: this.o.agora() + espera(tentativas, this.o.esperaBaseMs, this.o.esperaMaxMs),
          // continua "a enviar", mas a tela mostra por que ainda não foi
          erro: r.error.code === '42501' && tentativas >= 3 ? semPermissao() : mensagemErro(r.error),
        })
        await this.avisar()
        break
      }
      await this.avisar()
    }
  }

  private async avisar(): Promise<void> {
    if (this.ouvintes.size === 0) return
    const acoes = await this.listar()
    for (const cb of this.ouvintes) cb(acoes)
  }

  /**
   * Liga o reenvio automático: quando o sinal volta, quando o app volta à tela e a cada `intervaloMs`.
   * Devolve a função que desliga.
   */
  ligar(alvo: Pick<Window, 'addEventListener' | 'removeEventListener'> = window, intervaloMs = 15_000): () => void {
    const tratar = (p: Promise<void>) => { p.catch(() => { /* armazém indisponível: tenta na próxima */ }) }
    const ir = () => tratar(this.processar())
    const voltou = () => tratar(this.sinalVoltou())
    const visivel = () => { if (typeof document === 'undefined' || document.visibilityState === 'visible') voltou() }
    alvo.addEventListener('online', voltou)
    alvo.addEventListener('visibilitychange', visivel)
    const t = setInterval(ir, intervaloMs)
    try { void navigator.storage?.persist?.() } catch { /* sem suporte */ }
    ir()
    return () => {
      alvo.removeEventListener('online', voltou)
      alvo.removeEventListener('visibilitychange', visivel)
      clearInterval(t)
    }
  }
}

// ---------------------------------------------------------------- armazéns

export function armazemMemoria(): Armazem {
  const m = new Map<string, Acao>()
  return {
    todas: async () => [...m.values()].map((a) => ({ ...a })),
    gravar: async (a) => { m.set(a.id, { ...a }) },
    atualizar: async (a) => { if (m.has(a.id)) m.set(a.id, { ...a }) },
    apagar: async (id) => { m.delete(id) },
  }
}

const BANCO = 'pet-movel-van'
const LOJA_ACOES = 'acoes'
const LOJA_LISTAS = 'listas'

function abrir(fabrica: IDBFactory): Promise<IDBDatabase> {
  return new Promise((ok, falha) => {
    const req = fabrica.open(BANCO, 1)
    req.onupgradeneeded = () => {
      const db = req.result
      if (!db.objectStoreNames.contains(LOJA_ACOES)) db.createObjectStore(LOJA_ACOES, { keyPath: 'id' })
      if (!db.objectStoreNames.contains(LOJA_LISTAS)) db.createObjectStore(LOJA_LISTAS)
    }
    req.onsuccess = () => ok(req.result)
    req.onerror = () => falha(req.error)
  })
}

function pedido<T>(db: IDBDatabase, loja: string, modo: IDBTransactionMode, fazer: (s: IDBObjectStore) => IDBRequest): Promise<T> {
  return new Promise((ok, falha) => {
    const tx = db.transaction(loja, modo)
    const req = fazer(tx.objectStore(loja))
    tx.oncomplete = () => ok(req.result as T)
    tx.onerror = () => falha(tx.error)
    tx.onabort = () => falha(tx.error)
  })
}

/** Armazém no IndexedDB do celular: sobrevive a recarregar a página e a fechar o app. */
export function armazemIndexedDB(fabrica: IDBFactory = indexedDB): Armazem {
  let db: Promise<IDBDatabase> | null = null
  const conexao = () => {
    db ??= abrir(fabrica).then((c) => {
      // o sistema pode fechar a conexão com o app em segundo plano: abre de novo na próxima vez
      c.onclose = () => { db = null }
      c.onversionchange = () => { c.close(); db = null }
      return c
    })
    db.catch(() => { db = null })
    return db
  }
  const usar = async <T>(modo: IDBTransactionMode, fazer: (s: IDBObjectStore) => IDBRequest): Promise<T> => {
    try {
      return await pedido<T>(await conexao(), LOJA_ACOES, modo, fazer)
    } catch {
      db = null // conexão velha ou fechada: uma nova tentativa
      return pedido<T>(await conexao(), LOJA_ACOES, modo, fazer)
    }
  }
  return {
    todas: () => usar<Acao[]>('readonly', (s) => s.getAll()),
    gravar: async (a) => { await usar('readwrite', (s) => s.put(a)) },
    atualizar: async (a) => {
      // ler e gravar na mesma transação: não ressuscita ação que outra aba já entregou
      const c = await conexao()
      await new Promise<void>((ok, falha) => {
        const tx = c.transaction(LOJA_ACOES, 'readwrite')
        const loja = tx.objectStore(LOJA_ACOES)
        const req = loja.get(a.id)
        req.onsuccess = () => { if (req.result) loja.put(a) }
        tx.oncomplete = () => ok()
        tx.onerror = () => falha(tx.error)
        tx.onabort = () => falha(tx.error)
      })
    },
    apagar: async (id) => { await usar('readwrite', (s) => s.delete(id)) },
  }
}

// ---------------------------------------------------------------- lista do dia guardada

/** Listas de dias com mais de 2 dias (data no fim da chave, ex.: `lista:<van>:2026-12-01`) são apagadas (LGPD). */
export const DIAS_GUARDADOS = 2

/** Data de corte: listas de dias antes dela saem do celular. */
export function corteListas(agora: Date): string {
  const hoje = agora.toLocaleDateString('en-CA', { timeZone: 'America/Sao_Paulo' })
  return new Date(new Date(`${hoje}T12:00:00Z`).getTime() - DIAS_GUARDADOS * 86_400_000).toISOString().slice(0, 10)
}

/**
 * Guarda a lista do dia (atendimentos, pets, contatos de leva e busca) para trabalhar sem sinal.
 * Na mesma hora apaga as listas de dias antigos (nomes, endereços e recados não ficam no celular).
 */
export async function guardarLista(chave: string, dados: unknown, fabrica: IDBFactory = indexedDB, agora = new Date()): Promise<void> {
  if (listasBloqueadas) return // saiu: carga que estava em voo não devolve a lista ao celular (R81)
  const corte = corteListas(agora)
  const db = await abrir(fabrica)
  try {
    await new Promise<void>((ok, falha) => {
      const tx = db.transaction(LOJA_LISTAS, 'readwrite')
      const loja = tx.objectStore(LOJA_LISTAS)
      loja.put({ dados, guardadaEm: agora.toISOString() }, chave)
      const cursor = loja.openKeyCursor()
      cursor.onsuccess = () => {
        const c = cursor.result
        if (!c) return
        const dia = /(\d{4}-\d{2}-\d{2})$/.exec(String(c.key))?.[1]
        if (dia && dia < corte && c.key !== chave) loja.delete(c.key)
        c.continue()
      }
      tx.oncomplete = () => ok()
      tx.onerror = () => falha(tx.error)
      tx.onabort = () => falha(tx.error)
    })
  } finally {
    db.close()
  }
}

export async function lerLista<T>(chave: string, fabrica: IDBFactory = indexedDB): Promise<{ dados: T; guardadaEm: string } | null> {
  const db = await abrir(fabrica)
  try {
    return (await pedido<{ dados: T; guardadaEm: string } | undefined>(db, LOJA_LISTAS, 'readonly', (s) => s.get(chave))) ?? null
  } finally {
    db.close()
  }
}

/**
 * Apaga do celular as listas guardadas (nomes, endereços, recados) ao sair ou quando o acesso é recusado (LGPD, R81).
 * As ações ainda não enviadas ficam: nada da equipe é apagado sem ela descartar (D-036).
 */
let listasBloqueadas = false
/** Acesso confirmado de novo (login): as listas voltam a ser guardadas. */
export function liberarListas(): void {
  listasBloqueadas = false
}

export async function apagarListas(fabrica: IDBFactory | undefined = typeof indexedDB === 'undefined' ? undefined : indexedDB): Promise<void> {
  listasBloqueadas = true
  if (!fabrica) return
  const db = await abrir(fabrica)
  try {
    await pedido(db, LOJA_LISTAS, 'readwrite', (s) => s.clear())
  } finally {
    db.close()
  }
}

/**
 * Chave de um contato de leva e busca na lista guardada: cliente + nome.
 * Nunca o `contato.id`: o cadastro recria os ids dos contatos ao salvar a ficha.
 */
export function chaveContato(c: { cliente_id: string; nome: string }): string {
  return `${c.cliente_id}|${c.nome.trim().toLocaleLowerCase('pt-BR')}`
}

// ---------------------------------------------------------------- fila do celular da van


/** Renova o token se estiver perto de vencer. Sem sessão ou sem sinal para renovar: false (as ações esperam). */
export async function renovarSessaoSupabase(forcar = false): Promise<boolean> {
  if (!supabase) return false
  const { data } = await supabase.auth.getSession()
  const s = data.session
  if (!s) return false
  const vence = (s.expires_at ?? 0) * 1000
  if (!forcar && vence - Date.now() > 60_000) return true
  const r = await supabase.auth.refreshSession()
  return !r.error && !!r.data.session
}

export type ErroUpload = { message: string; status?: number | string; statusCode?: number | string } | null

/**
 * Envia a ação; a foto guardada junto com a ação (`_foto`, no bucket `_bucket`, padrão 'cupons') sobe primeiro.
 * - já enviada antes (409, "exists"/"duplicate"): segue;
 * - recusa definitiva do Storage (4xx, menos 408, 409, 429 e token vencido): o gasto vai sem a foto e a
 *   entrega leva o aviso 'foto_nao_enviada' (a fila não trava os toques seguintes);
 * - rede, 5xx, 429 ou token: erro sem código = tenta de novo depois.
 */
export async function enviarComCupom(
  funcao: string, args: Record<string, unknown>,
  subir: (caminho: string, foto: Blob, bucket: string) => Promise<ErroUpload>,
  chamar: (funcao: string, args: Record<string, unknown>) => Promise<RespostaBanco>,
): Promise<RespostaBanco> {
  const { _foto, _bucket, ...resto } = args
  // bucket da foto: 'cupons' (gasto) por padrão; 'atendimentos' para as fotos do recado (19/12)
  const bucket = typeof _bucket === 'string' ? _bucket : 'cupons'
  let aviso: string | undefined
  if (_foto instanceof Blob && typeof resto.p_foto === 'string') {
    let erro: ErroUpload
    try {
      erro = await subir(resto.p_foto, _foto, bucket)
    } catch (e) {
      return { data: null, error: { name: (e as Error)?.name, message: (e as Error)?.message } }
    }
    if (erro) {
      const st = Number(erro.statusCode ?? erro.status)
      const jaExiste = st === 409 || /exist|duplicate/i.test(erro.message)
      const token = st === 401 || /jwt|token|unauthori[sz]ed/i.test(erro.message)
      if (!jaExiste) {
        if (st >= 400 && st < 500 && ![408, 429].includes(st) && !token) {
          aviso = 'foto_nao_enviada'
          // a ação só existe para a foto (recado da equipe): fica no celular como "não aceita" (a foto não se perde;
          // a equipe tenta de novo ou descarta) e a fila segue com as próximas
          if (funcao === 'anexar_foto_atendimento') {
            return { data: null, error: { code: '22023', message: 'A foto não foi aceita pelo servidor. Toque em tentar de novo.' } }
          }
          delete resto.p_foto
        } else {
          return { data: null, error: { message: erro.message } } // sem código: tenta de novo
        }
      }
    }
  }
  const r = await chamar(funcao, resto)
  return aviso && !r.error ? { ...r, aviso } : r
}

let filaVan: Fila | null = null

/** A fila única do celular (IndexedDB + Supabase). */
export function filaDaVan(): Fila | null {
  if (!supabase || typeof indexedDB === 'undefined') return null
  const banco = supabase
  filaVan ??= new Fila({
    armazem: armazemIndexedDB(),
    enviar: (funcao, args) => enviarComCupom(funcao, args,
      async (caminho, foto, bucket) => (await banco.storage.from(bucket).upload(caminho, foto, { contentType: 'image/jpeg' })).error,
      async (f, a) => {
        const r = await banco.rpc(f, a).abortSignal(AbortSignal.timeout(20_000))
        return { data: r.data, error: r.error }
      }),
    renovarSessao: renovarSessaoSupabase,
    usuarioAtual: async () => (await banco.auth.getSession()).data.session?.user.id ?? null,
  })
  return filaVan
}
