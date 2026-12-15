import { normalizar } from './formatos'

/**
 * U65 · Prédio sem condomínio: acha 3 ou mais clientes ativos no mesmo endereço (rua e número, ou CEP e
 * número) sem condomínio, para a tela Clientes sugerir cadastrar o condomínio.
 */

export const MINIMO_CLIENTES_PREDIO = 3

export type ClienteSemCondominio = {
  id: string
  nome: string
  cep: string | null
  rua: string | null
  numero: string | null
  bairro: string | null
  cidade: string | null
}

export type CondominioEndereco = { id: string; cep: string | null; rua: string | null; numero: string | null }

export type GrupoPredio = {
  /** Todas as chaves do grupo (o "Ignorar" grava todas). */
  chaves: string[]
  clientes: ClienteSemCondominio[]
  /** Endereço para mostrar: a forma mais usada entre os clientes. */
  rua: string
  numero: string
  bairro: string | null
  /** Condomínio já cadastrado com esse mesmo endereço (o Carlos só confirma). */
  condominioId: string | null
}

// Abreviações comuns no começo ou no meio do nome da rua.
const ABREVIACOES: Record<string, string> = {
  r: 'rua', av: 'avenida', avda: 'avenida', al: 'alameda', pc: 'praca', pca: 'praca', pr: 'praca',
  est: 'estrada', estr: 'estrada', rod: 'rodovia', tv: 'travessa', trav: 'travessa', lgo: 'largo', lg: 'largo',
  dr: 'doutor', dra: 'doutora', prof: 'professor', profa: 'professora', eng: 'engenheiro', sen: 'senador',
  dep: 'deputado', gov: 'governador', pres: 'presidente', cel: 'coronel', gen: 'general', mal: 'marechal',
  cap: 'capitao', ten: 'tenente', sgt: 'sargento', cmte: 'comandante', sta: 'santa', sto: 'santo', s: 'sao',
  n: 'nossa', sra: 'senhora', pe: 'padre', fr: 'frei', d: 'dom', vl: 'vila', jd: 'jardim',
}
// Palavras que não ajudam a distinguir ("Rua João de Barros" = "Rua João Barros").
const SEM_PESO = new Set(['de', 'da', 'do', 'das', 'dos'])

/** "R. Dr. José de Alencar" → "rua doutor jose alencar". */
export function normalizarRua(rua: string): string {
  return normalizar(rua)
    .replace(/[^a-z0-9]+/g, ' ')
    .split(' ')
    .filter(Boolean)
    .map((p) => ABREVIACOES[p] ?? p)
    .filter((p) => !SEM_PESO.has(p))
    .join(' ')
}

/** Só o número do prédio: "100", "100-A" e "nº 100" viram "100". Sem número (s/n): null. */
export function normalizarNumero(numero: string | null | undefined): string | null {
  return numero?.match(/\d+/)?.[0]?.replace(/^0+(?=\d)/, '') ?? null
}

/** Rua e número; quando o número veio junto da rua ("Rua X, 100"), separa. */
function ruaENumero(rua: string | null, numero: string | null): { rua: string; numero: string | null } {
  const r = (rua ?? '').trim()
  const n = normalizarNumero(numero)
  if (n || !r) return { rua: r, numero: n }
  const junto = r.match(/^(.*?)[,\s]+(?:n[º°o.]?\s*)?(\d+)\s*$/i)
  return junto ? { rua: junto[1].trim(), numero: normalizarNumero(junto[2]) } : { rua: r, numero: null }
}

/**
 * Chaves de endereço: "rua:<rua normalizada>|<número>" e "cep:<cep>|<número>". CEP geral de cidade
 * (termina em 000) não vira chave, porque ruas diferentes dividem o mesmo CEP.
 */
export function chavesEndereco(c: { cep: string | null; rua: string | null; numero: string | null }): string[] {
  const { rua, numero } = ruaENumero(c.rua, c.numero)
  if (!numero) return []
  const chaves: string[] = []
  const r = normalizarRua(rua)
  if (r) chaves.push(`rua:${r}|${numero}`)
  const cep = (c.cep ?? '').replace(/\D/g, '')
  if (cep.length === 8 && !cep.endsWith('000')) chaves.push(`cep:${cep}|${numero}`)
  return chaves
}

/** A forma mais usada; no empate, a mais completa ("Rua das Flores" antes de "R. Flores"). */
function maisComum(valores: string[]): string {
  const conta = new Map<string, number>()
  for (const v of valores) conta.set(v, (conta.get(v) ?? 0) + 1)
  return [...conta].sort((a, b) => b[1] - a[1] || b[0].length - a[0].length || a[0].localeCompare(b[0]))[0]?.[0] ?? ''
}

/**
 * Agrupa os clientes por endereço (um grupo junta quem divide qualquer chave) e devolve os grupos com
 * `minimo` clientes ou mais que não foram ignorados, do maior para o menor.
 */
export function agruparPredios(
  clientes: ClienteSemCondominio[],
  ignoradas: Iterable<string>,
  condominios: CondominioEndereco[] = [],
  minimo = MINIMO_CLIENTES_PREDIO,
): GrupoPredio[] {
  // união das chaves: cada chave aponta para um "dono"; clientes que dividem chave ficam no mesmo dono
  const pai = new Map<string, string>()
  const raiz = (k: string): string => {
    let r = k
    while (pai.get(r) !== r) r = pai.get(r)!
    pai.set(k, r)
    return r
  }
  const chavesDe = new Map<string, string[]>()
  for (const c of clientes) {
    const ks = chavesEndereco(c)
    if (ks.length === 0) continue
    chavesDe.set(c.id, ks)
    for (const k of ks) if (!pai.has(k)) pai.set(k, k)
    for (const k of ks.slice(1)) pai.set(raiz(k), raiz(ks[0]))
  }

  const grupos = new Map<string, { chaves: Set<string>; clientes: ClienteSemCondominio[] }>()
  for (const c of clientes) {
    const ks = chavesDe.get(c.id)
    if (!ks) continue
    const r = raiz(ks[0])
    const g = grupos.get(r) ?? { chaves: new Set<string>(), clientes: [] }
    ks.forEach((k) => g.chaves.add(k))
    g.clientes.push(c)
    grupos.set(r, g)
  }

  const ignorado = new Set(ignoradas)
  const condominioPorChave = new Map<string, string>()
  for (const co of condominios) for (const k of chavesEndereco(co)) condominioPorChave.set(k, co.id)

  return [...grupos.values()]
    .filter((g) => g.clientes.length >= minimo && ![...g.chaves].some((k) => ignorado.has(k)))
    .map((g) => {
      const enderecos = g.clientes.map((c) => ruaENumero(c.rua, c.numero))
      const chaves = [...g.chaves].sort()
      return {
        chaves,
        clientes: [...g.clientes].sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR')),
        rua: maisComum(enderecos.map((e) => e.rua)),
        numero: maisComum(enderecos.map((e) => e.numero ?? '')),
        bairro: maisComum(g.clientes.map((c) => c.bairro ?? '')) || null,
        condominioId: chaves.map((k) => condominioPorChave.get(k)).find(Boolean) ?? null,
      }
    })
    .sort((a, b) => b.clientes.length - a.clientes.length || a.rua.localeCompare(b.rua, 'pt-BR'))
}
