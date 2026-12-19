/** U54: condomínio de prédios (padrão) ou de casas. Os campos do cliente são os mesmos (torre, apto). */
export type TipoCondominio = 'predios' | 'casas'

export const TIPOS_CONDOMINIO: { valor: TipoCondominio; rotulo: string }[] = [
  { valor: 'predios', rotulo: 'Prédio' },
  { valor: 'casas', rotulo: 'Casa' },
]

/**
 * Ficha do cliente (Thábata 19/12): "Casa" ou "Prédio" em condomínio é o tipo do condomínio, não fica guardado à
 * parte. Escolher Casa mostra só os condomínios de casas (e Prédio, só os de prédios); ao abrir a ficha, a escolha
 * vem do condomínio do cliente. O condomínio já escolhido continua na lista mesmo se for do outro tipo.
 */
export function formaDoCondominio(tipo: TipoCondominio | null | undefined): 'casa' | 'predio' {
  return tipo === 'casas' ? 'casa' : 'predio'
}

export function condominiosDaForma<T extends { id: string; tipo?: TipoCondominio | null }>(
  lista: T[], forma: 'casa' | 'predio' | 'comercial', selecionado?: string | null,
): T[] {
  if (forma === 'comercial') return lista
  return lista.filter((c) => c.id === selecionado || formaDoCondominio(c.tipo) === forma)
}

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
