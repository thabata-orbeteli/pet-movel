import type { ButtonHTMLAttributes } from 'react'

type Props = ButtonHTMLAttributes<HTMLButtonElement> & {
  variante?: 'principal' | 'secundario' | 'discreto' | 'perigo' | 'voltar'
  /** Ainda maior (56 px), para o app da van. */
  grande?: boolean
}

/** Botão com no mínimo 44 px de altura. */
export default function Botao({ variante = 'principal', grande, className = '', type = 'button', ...resto }: Props) {
  const base = variante === 'principal' ? 'botao-principal' : variante === 'discreto' ? 'botao-discreto'
    : variante === 'perigo' ? 'botao-perigo' : variante === 'voltar' ? 'botao-voltar' : 'botao-secundario'
  return <button type={type} className={`${base} ${grande ? 'min-h-14 text-lg px-6' : ''} ${className}`} {...resto} />
}
