import { useId, useState } from 'react'
import { formatarWhatsApp, whatsappParaBanco } from '../lib/formatos'

type Props = {
  valor: string | null // formato do banco: +5511999998888
  onChange: (whatsapp: string | null) => void
  rotulo?: string
}

/** WhatsApp com máscara (11) 99999-8888; entrega +55DDDnúmero ou null enquanto incompleto. */
export default function CampoWhatsApp({ valor, onChange, rotulo = 'WhatsApp' }: Props) {
  const id = useId()
  const [texto, setTexto] = useState(valor ? formatarWhatsApp(valor) : '')
  const [tocado, setTocado] = useState(false)
  const invalido = tocado && texto !== '' && whatsappParaBanco(texto) === null

  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={id} className="font-semibold">
        {rotulo}
      </label>
      <div className="flex items-center gap-2">
        {!texto.startsWith('+') && (
          <span className="text-suave" aria-hidden="true">
            +55
          </span>
        )}
        <input
          id={id}
          className="campo flex-1"
          type="tel"
          inputMode="tel"
          autoComplete="tel"
          placeholder="(11) 99999-8888"
          value={texto}
          aria-invalid={invalido}
          onChange={(e) => {
            const formatado = formatarWhatsApp(e.target.value)
            setTexto(formatado)
            onChange(whatsappParaBanco(formatado))
          }}
          onBlur={() => setTocado(true)}
        />
      </div>
      {invalido && <p className="text-sm text-erro">Número incompleto: DDD + número.</p>}
      <p className="text-xs text-suave">Fora do Brasil: comece com + e o código do país (ex.: +1 305 555 0100).</p>
    </div>
  )
}
