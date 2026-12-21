import { useId, useState, type ChangeEvent } from 'react'

type Props = {
  rotulo: string
  value: string
  onChange: (e: ChangeEvent<HTMLInputElement>) => void
  autoComplete: 'current-password' | 'new-password'
  required?: boolean
}

/**
 * Campo de senha com botão "Ver" (Tata 21/12: o Carlos às vezes erra a senha). Mostra só o que está sendo digitado:
 * a senha já salva não tem como aparecer (o login guarda só uma versão embaralhada sem volta).
 */
export default function CampoSenha({ rotulo, value, onChange, autoComplete, required }: Props) {
  const id = useId()
  const [ver, setVer] = useState(false)
  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={id} className="font-semibold">{rotulo}</label>
      <div className="relative">
        <input id={id} className="campo w-full pr-24" type={ver ? 'text' : 'password'} value={value} onChange={onChange}
          autoComplete={autoComplete} autoCapitalize="none" autoCorrect="off" spellCheck={false} required={required} />
        <button type="button" onClick={() => setVer((v) => !v)} aria-pressed={ver}
          aria-label={ver ? `Esconder ${rotulo.toLowerCase()}` : `Ver ${rotulo.toLowerCase()}`}
          className="absolute right-1 top-1/2 -translate-y-1/2 min-h-11 min-w-11 px-3 rounded-lg font-semibold text-sm text-amarelo-escuro hover:bg-fundo">
          {ver ? 'Esconder' : 'Ver'}
        </button>
      </div>
    </div>
  )
}
