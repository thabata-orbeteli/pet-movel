import { useId, useState } from 'react'
import { formatarReais, lerReais } from '../lib/formatos'

type Props = {
  valor: number | null
  onChange: (valor: number | null) => void
  rotulo: string
}

/** Valor em reais. Aceita "80", "80,50", "1.234,56"; mostra "R$ 1.234,56" ao sair do campo. */
export default function CampoDinheiro({ valor, onChange, rotulo }: Props) {
  const id = useId()
  const [texto, setTexto] = useState(valor == null ? '' : formatarReais(valor))
  const [valorVisto, setValorVisto] = useState(valor)
  // Valor mudou de fora (ex.: o pai zerou depois de gravar): o campo acompanha. Se o novo valor é só o eco do
  // que a pessoa está digitando, o texto fica como está (sem atrapalhar a digitação).
  if (valor !== valorVisto) {
    setValorVisto(valor)
    if (valor !== (lerReais(texto) ?? null)) setTexto(valor == null ? '' : formatarReais(valor))
  }
  const lido = lerReais(texto)
  const invalido = Number.isNaN(lido)

  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={id} className="font-semibold">
        {rotulo}
      </label>
      <input
        id={id}
        className="campo text-right"
        inputMode="decimal"
        placeholder="R$ 0,00"
        value={texto}
        aria-invalid={invalido}
        onChange={(e) => {
          setTexto(e.target.value)
          const n = lerReais(e.target.value)
          if (!Number.isNaN(n)) onChange(n)
        }}
        onFocus={() => setTexto(valor == null ? '' : String(valor.toFixed(2)).replace('.', ','))}
        onBlur={() => {
          if (!invalido) setTexto(lido == null ? '' : formatarReais(lido))
        }}
      />
      {invalido && <p className="text-sm text-erro">Valor inválido. Exemplo: 80,50</p>}
    </div>
  )
}
