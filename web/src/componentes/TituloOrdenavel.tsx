import { useState } from 'react'

/** Coluna e sentido escolhidos. Tocar na mesma coluna inverte; em outra, começa pelo maior (ou de A a Z, se for `texto`). */
export function useOrdem<C extends string>(inicial: C, texto: C) {
  const [ordem, setOrdem] = useState<{ coluna: C; crescente: boolean }>({ coluna: inicial, crescente: inicial === texto })
  const ordenar = (coluna: C) =>
    setOrdem((o) => ({ coluna, crescente: o.coluna === coluna ? !o.crescente : coluna === texto }))
  return { ...ordem, ordenar }
}

/** Título de coluna que ordena a tabela: ▲ ou ▼ na coluna escolhida, ↕ claro nas outras. */
export default function TituloOrdenavel<C extends string>({ coluna, ordem, direita, children }: {
  coluna: C
  ordem: ReturnType<typeof useOrdem<C>>
  /** Coluna de valor, alinhada à direita como as células. */
  direita?: boolean
  children: string
}) {
  const ativa = ordem.coluna === coluna
  return (
    <th className={`py-1 pr-2 ${direita ? 'text-right' : ''}`} aria-sort={ativa ? (ordem.crescente ? 'ascending' : 'descending') : 'none'}>
      <button type="button" className={`min-h-11 font-semibold ${direita ? 'text-right' : 'text-left'}`} onClick={() => ordem.ordenar(coluna)}>
        {children}{'\u00a0'}
        <span aria-hidden="true" className={ativa ? '' : 'text-suave'}>{ativa ? (ordem.crescente ? '▲' : '▼') : '↕'}</span>
      </button>
    </th>
  )
}
