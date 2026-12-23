import { useId, useState } from 'react'
import { formatarReais, lerReais } from '../lib/formatos'

type Props = {
  valor: number | null
  onChange: (valor: number | null) => void
  rotulo: string
  /** aceita valor negativo com "-" na frente (ex.: saldo da conta no vermelho) */
  aceitaNegativo?: boolean
  /** rótulo só para leitor de tela (linhas de tabela, onde o cabeçalho da coluna já diz o que é) */
  semRotulo?: boolean
}

function ler(texto: string, aceitaNegativo: boolean): number | null {
  const t = texto.trim()
  if (aceitaNegativo && t.startsWith('-')) {
    const n = lerReais(t.slice(1))
    return n == null ? NaN : n === 0 ? 0 : -n
  }
  return lerReais(t)
}

/** Valor em reais. Aceita "80", "80,50", "1.234,56"; mostra "R$ 1.234,56" ao sair do campo. */
export default function CampoDinheiro({ valor, onChange, rotulo, aceitaNegativo = false, semRotulo }: Props) {
  const id = useId()
  const [texto, setTexto] = useState(valor == null ? '' : formatarReais(valor))
  const [valorVisto, setValorVisto] = useState(valor)
  // Valor mudou de fora (ex.: o pai zerou depois de gravar): o campo acompanha. Se o novo valor é só o eco do
  // que a pessoa está digitando, o texto fica como está (sem atrapalhar a digitação).
  if (valor !== valorVisto) {
    setValorVisto(valor)
    if (valor !== (ler(texto, aceitaNegativo) ?? null)) setTexto(valor == null ? '' : formatarReais(valor))
  }
  const lido = ler(texto, aceitaNegativo)
  const invalido = Number.isNaN(lido)

  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={id} className={semRotulo ? 'sr-only' : 'font-semibold'}>
        {rotulo}
      </label>
      <input
        id={id}
        className="campo w-full text-right"
        inputMode="decimal"
        placeholder="R$ 0,00"
        value={texto}
        aria-invalid={invalido}
        onChange={(e) => {
          setTexto(e.target.value)
          const n = ler(e.target.value, aceitaNegativo)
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
