/** U54: condomínio de prédios (padrão) ou de casas. Os campos do cliente são os mesmos (torre, apto). */
export type TipoCondominio = 'predios' | 'casas'

export const TIPOS_CONDOMINIO: { valor: TipoCondominio; rotulo: string }[] = [
  { valor: 'predios', rotulo: 'Prédios' },
  { valor: 'casas', rotulo: 'Casas' },
]

/** Rótulos de `torre` e `apto`: Torre/Apto em prédios; Quadra/Casa em condomínio de casas. */
export function rotulosUnidade(tipo: TipoCondominio | null | undefined): { torre: string; apto: string } {
  return tipo === 'casas' ? { torre: 'Quadra', apto: 'Casa' } : { torre: 'Torre', apto: 'Apto' }
}

/**
 * Chave de parada do condomínio: em condomínio de casas a van anda lá dentro e cada cliente é uma parada
 * (como casa), então devolve null; em prédios, o id do condomínio. Mesma regra de priv.paradas.
 */
export function chaveParada(c: { id: string; tipo?: TipoCondominio | null } | null | undefined): string | null {
  if (!c || c.tipo === 'casas') return null
  return c.id
}
