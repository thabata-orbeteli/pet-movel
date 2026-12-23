import { useState } from 'react'
import { Link } from 'react-router'
import LegendaCores from './LegendaCores'

/** "Dia | Semana" da Agenda (Tata 23/12): pílula cinza, o escolhido em branco; o amarelo fica só no botão principal. */
export function DiaOuSemana({ atual, linkDia, linkSemana }: { atual: 'dia' | 'semana'; linkDia: string; linkSemana: string }) {
  const classe = (ativo: boolean) =>
    `min-h-10 pointer-fine:min-h-8 px-4 rounded-full font-semibold no-underline inline-flex items-center ${ativo ? 'bg-white text-escuro! shadow-sm' : 'text-suave! hover:text-escuro!'}`
  return (
    <nav aria-label="Ver por" className="inline-flex rounded-full bg-neutro-fundo p-0.5">
      {([['dia', 'Dia', linkDia], ['semana', 'Semana', linkSemana]] as const).map(([v, rotulo, para]) =>
        v === atual
          ? <span key={v} aria-current="page" className={classe(true)}>{rotulo}</span>
          : <Link key={v} to={para} className={classe(false)}>{rotulo}</Link>)}
    </nav>
  )
}

/** Legenda das cores recolhida (Tata 23/12): abre no toque e ocupa a linha de baixo. */
export function CoresDosCartoes() {
  const [aberta, setAberta] = useState(false)
  return (
    <>
      <button type="button" aria-expanded={aberta} onClick={() => setAberta(!aberta)}
        className="min-h-11 sm:ml-auto text-suave hover:text-escuro">
        Cores dos cartões <span aria-hidden="true">{aberta ? '▴' : '▾'}</span>
      </button>
      {aberta && <LegendaCores className="basis-full pb-2" />}
    </>
  )
}
