import { DIAS_SEMANA } from '../lib/painel'

/** Sete botões, segunda a domingo: em que dias a pessoa costuma vir (U121). Nenhum = só quando o Carlos chama. */
export default function DiasCostume({ rotulo, dias, desabilitado, onTrocar }: {
  rotulo: string; dias: number[]; desabilitado?: boolean; onTrocar: (dias: number[]) => void
}) {
  return (
    <div role="group" aria-label={rotulo} className="flex flex-wrap gap-1.5">
      {[1, 2, 3, 4, 5, 6, 7].map((d) => {
        const vem = dias.includes(d)
        return (
          <button key={d} type="button" aria-pressed={vem} aria-label={DIAS_SEMANA[d]} disabled={desabilitado}
            onClick={() => onTrocar(vem ? dias.filter((x) => x !== d) : [...dias, d].sort((a, b) => a - b))}
            className={`min-h-11 min-w-11 px-2 rounded-lg border text-sm font-semibold ${vem ? 'bg-escuro text-white border-escuro' : 'bg-white border-borda text-suave hover:border-escuro'}`}>
            {DIAS_SEMANA[d].slice(0, 3)}
          </button>
        )
      })}
    </div>
  )
}
