/** "Vai trabalhar?" Sim ou Não, num feriado (Thábata 23/12): na Escala da semana e na lista de Feriados. */
export default function TrabalhaFeriado({ rotulo, trabalha, desabilitado, onTrocar }: {
  /** para o leitor de tela: qual feriado */
  rotulo: string; trabalha: boolean | null; desabilitado?: boolean; onTrocar: (trabalha: boolean) => void
}) {
  return (
    <span role="group" aria-label={`Vai trabalhar? ${rotulo}`} className="inline-flex flex-wrap items-center gap-1 text-xs font-normal">
      <span className={trabalha === null ? 'font-semibold text-escuro' : 'text-suave'}>Vai trabalhar?</span>
      <span className="inline-flex gap-1">
        {([['Sim', true], ['Não', false]] as const).map(([texto, valor]) => (
          <button key={texto} type="button" aria-pressed={trabalha === valor} disabled={desabilitado}
          onClick={() => { if (trabalha !== valor) onTrocar(valor) }}
          className={`min-h-11 min-w-11 rounded-lg border px-2 text-sm font-semibold ${trabalha === valor ? 'border-amarelo bg-aviso text-escuro' : 'border-borda bg-white text-suave hover:border-escuro'}`}>
          {texto}
        </button>
        ))}
      </span>
    </span>
  )
}
