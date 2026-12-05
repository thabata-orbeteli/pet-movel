/** Fase de testes (U16): fotos das linhas apagadas, tiradas do Storage em lotes depois da exclusão no banco. */

export type ComFotos = { bucket: string | null; fotos: string[] | null }
export type Lote = { bucket: string; caminhos: string[] }
/** Remove um lote; devolve quantos saíram (lança em caso de erro). */
export type Remover = (bucket: string, caminhos: string[]) => Promise<number>

export const TAMANHO_LOTE = 100

export function contarFotos(itens: ComFotos[]): number {
  return itens.reduce((n, i) => n + (i.bucket ? (i.fotos?.length ?? 0) : 0), 0)
}

/** Agrupa por bucket (sem repetir caminho) e corta em lotes de até `tamanho`. */
export function lotesDeFotos(itens: ComFotos[], tamanho = TAMANHO_LOTE): Lote[] {
  const porBucket = new Map<string, Set<string>>()
  for (const i of itens) {
    if (!i.bucket || !i.fotos?.length) continue
    const s = porBucket.get(i.bucket) ?? new Set<string>()
    i.fotos.forEach((c) => s.add(c))
    porBucket.set(i.bucket, s)
  }
  const lotes: Lote[] = []
  for (const [bucket, s] of porBucket) {
    const todos = [...s]
    for (let k = 0; k < todos.length; k += tamanho) lotes.push({ bucket, caminhos: todos.slice(k, k + tamanho) })
  }
  return lotes
}

/** Remove lote a lote; erro num lote não para os outros. Devolve quantas saíram e quantas não. */
export async function removerEmLotes(lotes: Lote[], remover: Remover): Promise<{ removidas: number; falharam: number }> {
  let removidas = 0
  let falharam = 0
  for (const l of lotes) {
    try {
      const n = Math.min(await remover(l.bucket, l.caminhos), l.caminhos.length)
      removidas += n
      falharam += l.caminhos.length - n
    } catch {
      falharam += l.caminhos.length
    }
  }
  return { removidas, falharam }
}

/** "e 1 foto" / "e 3 fotos" (vazio sem fotos). */
export function textoFotos(n: number): string {
  if (n <= 0) return ''
  return n === 1 ? 'e 1 foto' : `e ${n} fotos`
}

/** "1 foto não saiu" / "3 fotos não saíram" (vazio se todas saíram). */
export function avisoFotos(falharam: number): string {
  if (falharam <= 0) return ''
  return falharam === 1
    ? '1 foto não saiu do armazenamento (o registro foi apagado mesmo assim).'
    : `${falharam} fotos não saíram do armazenamento (os registros foram apagados mesmo assim).`
}
