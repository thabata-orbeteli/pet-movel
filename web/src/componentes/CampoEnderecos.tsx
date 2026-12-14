import { useId, useState } from 'react'
import { completarEndereco, filtrarSugestoes } from '../lib/caixaEmail'

export type SugestaoEndereco = { nome: string; email: string; origem?: string; emails?: string[] }

/**
 * Destinatários de e-mail (vários, separados por vírgula) com sugestões enquanto digita:
 * clientes e prestadores do app e quem já trocou e-mail com a conta.
 */
export default function CampoEnderecos({ rotulo, valor, onChange, sugestoes }: {
  rotulo: string; valor: string; onChange: (v: string) => void; sugestoes: SugestaoEndereco[]
}) {
  const id = useId()
  const [aberta, setAberta] = useState(false)
  const [ativa, setAtiva] = useState(0)
  const lista = aberta ? filtrarSugestoes(valor, sugestoes) : []

  function escolher(s: SugestaoEndereco) {
    onChange(completarEndereco(valor, s.emails ? s.emails.join(', ') : s.email))
    setAtiva(0)
  }

  return (
    <div className="relative flex flex-col gap-1">
      <label htmlFor={id} className="font-semibold">{rotulo}</label>
      <input id={id} className="campo" type="text" inputMode="email" autoComplete="off" value={valor}
        role="combobox" aria-expanded={lista.length > 0} aria-controls={`${id}-lista`} aria-autocomplete="list"
        onChange={(e) => { onChange(e.target.value); setAberta(true); setAtiva(0) }}
        onFocus={() => setAberta(true)}
        onBlur={() => setTimeout(() => setAberta(false), 150)}
        onKeyDown={(e) => {
          if (!lista.length) return
          if (e.key === 'ArrowDown') { e.preventDefault(); setAtiva((a) => Math.min(a + 1, lista.length - 1)) }
          else if (e.key === 'ArrowUp') { e.preventDefault(); setAtiva((a) => Math.max(a - 1, 0)) }
          else if (e.key === 'Enter' || e.key === 'Tab') { e.preventDefault(); escolher(lista[ativa]) }
          else if (e.key === 'Escape') setAberta(false)
        }} />
      {lista.length > 0 && (
        <ul id={`${id}-lista`} role="listbox" aria-label={`Sugestões para ${rotulo}`}
          className="absolute top-full left-0 right-0 z-20 mt-1 rounded-xl border border-borda bg-white shadow-lg max-h-72 overflow-auto">
          {lista.map((s, i) => (
            <li key={s.email} role="option" aria-selected={i === ativa}
              onMouseDown={(e) => { e.preventDefault(); escolher(s) }}
              className={`px-3 py-2 min-h-11 cursor-pointer flex flex-col ${i === ativa ? 'bg-amarelo/30' : ''}`}>
              <span className="font-semibold">{s.nome || s.email}</span>
              <span className="text-sm text-suave">{s.emails ? s.emails.join(', ') : s.email}{s.origem ? ` · ${s.origem}` : ''}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
