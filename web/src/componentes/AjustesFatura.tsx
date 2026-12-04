import { useState } from 'react'
import { ajustarFatura, type AjusteFatura } from '../dados/fatura'
import { formatarReais } from '../lib/formatos'
import Botao from './Botao'
import CampoDinheiro from './CampoDinheiro'

const comSinal = (v: number) => (v < 0 ? `− ${formatarReais(-v)}` : `+ ${formatarReais(v)}`)

/**
 * Ajuste à mão na fatura (S09, D-115.4): ex.: o saldo de dezembro, de antes do sistema, na fatura de janeiro.
 * Acréscimo ou desconto, com motivo; entra no total e no em aberto. Errou: lance outro com o valor contrário.
 */
export default function AjustesFatura({ clienteId, mes, ajustes, fechado, aoMudar }: {
  clienteId: string; mes: string; ajustes: AjusteFatura[]; fechado: boolean; aoMudar: () => Promise<void>
}) {
  const [aberto, setAberto] = useState(false)
  const [valor, setValor] = useState<number | null>(null)
  const [desconto, setDesconto] = useState(false)
  const [motivo, setMotivo] = useState('')
  const [erro, setErro] = useState<string | null>(null)
  const [ocupado, setOcupado] = useState(false)

  async function guardar() {
    if (valor === null || valor <= 0) { setErro('Diga o valor do ajuste.'); return }
    if (!motivo.trim()) { setErro('Diga o motivo do ajuste.'); return }
    setOcupado(true)
    try {
      await ajustarFatura(clienteId, mes, desconto ? -valor : valor, motivo.trim())
      setErro(null); setAberto(false); setValor(null); setMotivo(''); setDesconto(false)
      await aoMudar()
    } catch (e) {
      setErro((e as Error).message)
    } finally {
      setOcupado(false)
    }
  }

  return (
    <section aria-label="Ajustes da fatura" className="rounded-xl border border-borda bg-white p-3 flex flex-col gap-2">
      <h2 className="font-bold text-lg">Ajustes da fatura</h2>
      {ajustes.length === 0 && <p className="text-suave">Nenhum ajuste.</p>}
      {ajustes.length > 0 && (
        <ul>
          {ajustes.map((a) => (
            <li key={a.id} className="flex justify-between gap-2">
              <span>{a.motivo}{a.criado_por ? <span className="text-sm text-suave"> · {a.criado_por}</span> : null}</span>
              <span className={a.valor < 0 ? 'text-erro' : ''}>{comSinal(a.valor)}</span>
            </li>
          ))}
        </ul>
      )}
      {erro && <p role="alert" className="text-erro font-semibold">{erro}</p>}
      {fechado ? (
        <p className="text-sm text-suave">Mês fechado: reabra o mês para ajustar.</p>
      ) : !aberto ? (
        <Botao variante="secundario" className="self-start" onClick={() => setAberto(true)}>Ajustar a fatura</Botao>
      ) : (
        <div role="group" aria-label="Novo ajuste" className="rounded-xl border-2 border-amarelo p-3 flex flex-col gap-2">
          <CampoDinheiro rotulo="Valor do ajuste" valor={valor} onChange={setValor} />
          <label className="flex items-center gap-2 min-h-11">
            <input type="checkbox" className="size-5" checked={desconto} onChange={(e) => setDesconto(e.target.checked)} />
            É desconto (diminui a fatura)
          </label>
          <label className="flex flex-col gap-1">
            <span className="font-semibold">Motivo</span>
            <input className="campo" value={motivo} maxLength={300} placeholder="saldo de dezembro"
              onChange={(e) => setMotivo(e.target.value)} />
          </label>
          <div className="flex gap-2">
            <Botao disabled={ocupado} onClick={() => void guardar()}>Guardar ajuste</Botao>
            <Botao variante="secundario" onClick={() => { setAberto(false); setErro(null) }}>Voltar</Botao>
          </div>
        </div>
      )}
    </section>
  )
}
