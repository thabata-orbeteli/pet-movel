import { useState } from 'react'
import { useCarregar } from './Carregavel'
import { listarServicos, mudarServico } from '../dados/precos'

/** Campo de minutos (0 a 300, inteiro). Grava ao sair do campo. */
function CampoMinutos({ valor, rotulo, onSalvar }: { valor: number; rotulo: string; onSalvar: (v: number) => Promise<void> }) {
  const [texto, setTexto] = useState(String(valor))
  const [estado, setEstado] = useState<'ok' | 'salvando' | 'erro'>('ok')

  async function sair() {
    const n = texto.trim() === '' ? 0 : Number(texto.trim())
    if (!Number.isInteger(n) || n < 0 || n > 300) return setEstado('erro')
    if (n === valor) return setTexto(String(n))
    setEstado('salvando')
    try {
      await onSalvar(n)
      setEstado('ok')
    } catch {
      setEstado('erro')
    }
  }

  return (
    <input aria-label={rotulo} aria-invalid={estado === 'erro'} inputMode="numeric"
      className={`campo w-20 text-right ${estado === 'erro' ? 'border-erro' : ''} ${estado === 'salvando' ? 'opacity-60' : ''}`}
      value={texto} onChange={(e) => setTexto(e.target.value)} onBlur={sair} />
  )
}

/**
 * U97 (Tata 22/12): "Peso na van" virou "Tempo do serviço", em minutos, em Configurações › Empresa. O banco calcula
 * dele quanto cada serviço pesa no limite de pets por van (tempo ÷ tempo do banho).
 */
export default function TempoServicos() {
  const servicos = useCarregar(listarServicos)
  const lista = (servicos.dados ?? []).filter((s) => s.ativo && s.tempo_min !== undefined)
  if (!lista.length) return null
  return (
    <section aria-labelledby="tempo-servicos" className="bg-white rounded-2xl border border-borda p-4 flex flex-col gap-2">
      <h2 id="tempo-servicos" className="text-xl font-bold">Tempo do serviço (min)</h2>
      <p className="text-sm text-suave">
        Tempo médio que o serviço leva. Serve para calcular quantos pets cabem na van e outras contas do app.
      </p>
      <ul className="divide-y divide-borda">
        {lista.map((s) => (
          <li key={s.id} className="min-h-11 py-1 flex items-center justify-between gap-2">
            <span className="font-semibold">{s.nome}</span>
            <span className="flex items-center gap-1">
              <CampoMinutos key={`${s.id}-${s.tempo_min ?? 0}`} rotulo={`Tempo do serviço · ${s.nome} (min)`} valor={Number(s.tempo_min ?? 0)}
                onSalvar={(v) => mudarServico(s.id, { tempo_min: v }).then(servicos.recarregar)} />
              <span className="text-suave">min</span>
            </span>
          </li>
        ))}
      </ul>
    </section>
  )
}
