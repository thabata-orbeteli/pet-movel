import type { ReactNode } from 'react'
import { Link } from 'react-router'

/**
 * Abas de uma tela (Tata 20/12: um padrão só em todo o admin). Desenho escolhido pela Tata em 20/12 (opção A das
 * abas de Despesas): abas sublinhadas numa linha que encosta no conteúdo; a aberta fica escura com sublinhado
 * amarelo grosso. Filtros de lista (Todas, Pendentes…) usam o componente Filtros.
 */
export default function Abas<T extends string>({ rotulo, abas, atual, onTrocar }: {
  rotulo: string; abas: readonly (readonly [T, ReactNode])[]; atual: T; onTrocar: (v: T) => void
}) {
  return (
    <div role="tablist" aria-label={rotulo} className="flex flex-wrap gap-x-6 border-b-2 border-borda">
      {abas.map(([valor, texto]) => (
        <button key={valor} type="button" role="tab" aria-selected={atual === valor}
          className={`min-h-11 px-1 -mb-0.5 border-b-4 font-bold inline-flex items-center gap-1 ${atual === valor ? 'border-amarelo text-escuro' : 'border-transparent text-suave hover:text-escuro hover:border-borda'}`}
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

/** Abas que são telas (endereços): mesmo desenho das Abas, com links (Tata 20/12: atalho que só navega não é botão). */
export function AbasLinks({ rotulo, abas, atual }: { rotulo: string; abas: readonly (readonly [string, ReactNode])[]; atual: string }) {
  return (
    <nav aria-label={rotulo} className="flex flex-wrap gap-x-6 border-b-2 border-borda">
      {abas.map(([para, texto]) => (
        <Link key={para} to={para} aria-current={atual === para ? 'page' : undefined}
          className={`min-h-11 px-1 -mb-0.5 border-b-4 font-bold inline-flex items-center gap-1 no-underline ${atual === para ? 'border-amarelo text-escuro!' : 'border-transparent text-suave! hover:text-escuro! hover:border-borda'}`}>
          {texto}
        </Link>
      ))}
    </nav>
  )
}
