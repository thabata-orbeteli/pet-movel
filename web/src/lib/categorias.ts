// Categorias em grupos (D-162): "Grupo › Nome". O mesmo nome pode existir em grupos diferentes (Vans › Manutenção,
// Gerador › Manutenção), então quem procura pelo nome só acha quando ele não se repete.
import { normalizar } from './formatos'

export const SEPARADOR = ' › '

const limpar = (t: string) => normalizar(t).replace(/\s*(›|>)\s*/g, ' › ').replace(/\s+/g, ' ')

/** "Vans › Pneus" ou "Vans > Pneus" → grupo e nome; sem grupo → grupo null. */
export function separarGrupo(texto: string): { grupo: string | null; nome: string } {
  const partes = texto.split(/\s*(?:›|>)\s*/).map((x) => x.trim()).filter(Boolean)
  if (partes.length >= 2) return { grupo: partes[0].slice(0, 60), nome: partes.slice(1).join(' ').slice(0, 80) }
  return { grupo: null, nome: texto.trim().slice(0, 80) }
}

/**
 * Acha a categoria pelo rótulo ("Grupo › Nome", sem diferença de acentos e maiúsculas) ou só pelo nome, quando ele
 * não se repete em outro grupo. `nome` das categorias pode ser o rótulo completo.
 */
export function acharCategoria<T extends { nome: string; rotulo?: string }>(texto: string | null | undefined, cats: T[]): T | undefined {
  if (!texto?.trim()) return undefined
  const t = limpar(texto)
  const rot = (c: T) => limpar(c.rotulo ?? c.nome)
  const exato = cats.find((c) => rot(c) === t)
  if (exato) return exato
  const ultimo = (x: string) => x.split(SEPARADOR).at(-1) ?? x
  const pelos = cats.filter((c) => ultimo(rot(c)) === ultimo(t))
  return pelos.length === 1 ? pelos[0] : undefined
}

/** Linhas "Grupo › Categoria" juntadas por grupo, na ordem em que o grupo aparece primeiro; sem grupo = grupo próprio. */
export function agruparPorGrupo<T extends { categoria: string }>(linhas: T[]): { grupo: string; itens: (T & { nome: string })[] }[] {
  const grupos: { grupo: string; itens: (T & { nome: string })[] }[] = []
  for (const l of linhas) {
    const i = l.categoria.indexOf(SEPARADOR)
    const grupo = i >= 0 ? l.categoria.slice(0, i) : l.categoria
    const nome = i >= 0 ? l.categoria.slice(i + SEPARADOR.length) : l.categoria
    let g = grupos.find((x) => x.grupo === grupo)
    if (!g) { g = { grupo, itens: [] }; grupos.push(g) }
    g.itens.push({ ...l, nome })
  }
  return grupos
}
