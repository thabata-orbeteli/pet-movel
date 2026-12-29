/** Observação pontual do Carlos (Tata 23/12): vale só para este atendimento, logo abaixo da janela. A fixa fica no cadastro do cliente. */
export default function ObservacaoDoDia({ valor, onChange }: { valor: string; onChange: (v: string) => void }) {
  return (
    <label className="flex flex-col gap-1 font-semibold">
      Observação somente desta data (opcional)
      <textarea className="campo py-2" rows={2} maxLength={500} value={valor} placeholder="A van vê no card deste atendimento"
        onChange={(e) => onChange(e.target.value)} />
    </label>
  )
}
