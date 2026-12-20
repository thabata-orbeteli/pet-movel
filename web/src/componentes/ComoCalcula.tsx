import type { ReactNode } from 'react'

/**
 * Tata 20/12 (revisão dos textos de ajuda): o texto da tela fica curto e a fórmula do cálculo fica aqui, fechada,
 * e abre ao tocar em "ⓘ Como é calculado".
 */
export default function ComoCalcula({ children }: { children: ReactNode }) {
  return (
    <details className="text-sm text-suave">
      <summary className="cursor-pointer underline min-h-11 inline-flex items-center">ⓘ Como é calculado</summary>
      <p className="mt-1">{children}</p>
    </details>
  )
}
