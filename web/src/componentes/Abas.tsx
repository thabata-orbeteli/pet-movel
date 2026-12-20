import type { ReactNode } from 'react'

/**
 * Abas de uma tela (Tata 20/12: um padrão só em todo o admin). A aba aberta fica amarela com borda escura;
 * as outras, brancas com borda clara. Filtros de lista (Todas, Pendentes…) usam o componente Filtros.
 */
export default function Abas<T extends string>({ rotulo, abas, atual, onTrocar }: {
  rotulo: string; abas: readonly (readonly [T, ReactNode])[]; atual: T; onTrocar: (v: T) => void
}) {
  return (
    <div role="tablist" aria-label={rotulo} className="flex flex-wrap gap-2">
      {abas.map(([valor, texto]) => (
        <button key={valor} type="button" role="tab" aria-selected={atual === valor}
          className={`min-h-11 px-4 rounded-xl border-2 font-semibold ${atual === valor ? 'border-escuro bg-amarelo' : 'border-borda bg-white hover:border-escuro'}`}
          onClick={() => onTrocar(valor)}>
          {texto}
        </button>
      ))}
    </div>
  )
}

/** Filtros de uma lista (Tata 20/12: mesmo desenho em todo o admin): pílulas, a escolhida escura. */
export function Filtros<T extends string>({ rotulo, opcoes, atual, onTrocar }: {
  rotulo: string; opcoes: readonly (readonly [T, ReactNode])[]; atual: T; onTrocar: (v: T) => void
}) {
  return (
    <div role="group" aria-label={rotulo} className="flex flex-wrap gap-2">
      {opcoes.map(([valor, texto]) => (
        <button key={valor} type="button" aria-pressed={atual === valor} onClick={() => onTrocar(valor)}
          className={`min-h-11 px-3 rounded-full border ${atual === valor ? 'bg-escuro text-white border-escuro' : 'bg-white border-borda hover:border-escuro'}`}>
          {texto}
        </button>
      ))}
    </div>
  )
}
