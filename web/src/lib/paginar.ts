/** O Supabase devolve no máximo 1000 linhas por consulta: busca em páginas até o fim. */
export const TAMANHO_PAGINA = 1000

type Resposta<T> = { data: T[] | null; error: { code?: string; message?: string } | null }

/**
 * `pagina(de, ate)` monta a consulta com `.range(de, ate)` (a consulta precisa ter `order`
 * estável, ex.: por nome e id). Para quando uma página vem com menos linhas que o tamanho.
 */
export async function buscarTudo<T>(
  pagina: (de: number, ate: number) => PromiseLike<Resposta<T>>,
  tamanho = TAMANHO_PAGINA,
): Promise<{ data: T[]; error: Resposta<T>['error'] }> {
  const todas: T[] = []
  for (let de = 0; ; de += tamanho) {
    const { data, error } = await pagina(de, de + tamanho - 1)
    if (error) return { data: todas, error }
    todas.push(...(data ?? []))
    if (!data || data.length < tamanho) return { data: todas, error: null }
  }
}
