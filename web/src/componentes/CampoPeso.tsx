import { useState } from 'react'

/** U82: peso do serviço na capacidade da van (0 a 5, uma casa). Grava ao sair do campo. */
export default function CampoPeso({ valor, rotulo, onSalvar }: { valor: number; rotulo: string; onSalvar: (v: number) => Promise<void> }) {
  const mostrar = (n: number) => n.toLocaleString('pt-BR', { maximumFractionDigits: 1 })
  const [texto, setTexto] = useState(mostrar(valor))
  const [estado, setEstado] = useState<'ok' | 'salvando' | 'erro'>('ok')

  async function sair() {
    const n = texto.trim() === '' ? 0 : Number(texto.replace(',', '.'))
    if (Number.isNaN(n) || n < 0 || n > 5) return setEstado('erro')
    const lido = Math.round(n * 10) / 10
    if (lido === valor) return setTexto(mostrar(lido))
    setEstado('salvando')
    try {
      await onSalvar(lido)
      setEstado('ok')
    } catch {
      setEstado('erro')
    }
  }

  return (
    <input aria-label={rotulo} aria-invalid={estado === 'erro'} inputMode="decimal"
      className={`campo w-20 text-right ${estado === 'erro' ? 'border-erro' : ''} ${estado === 'salvando' ? 'opacity-60' : ''}`}
      value={texto} onChange={(e) => setTexto(e.target.value)} onBlur={sair} />
  )
}
