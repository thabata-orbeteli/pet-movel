import { useEffect, useState } from 'react'
import { Link } from 'react-router'
import Botao from './Botao'
import { lerObservacaoCliente, salvarObservacaoCliente } from '../dados/clientes'

/**
 * Tata 23/12: a "Observação do cliente" é do Carlos, uma só, e fica para sempre (a da van vale só para o dia).
 * Muda na ficha e, com `acrescentar`, no "Guardar na ficha" do sininho. Ao agendar (`soLer`) ela só aparece: lá o Carlos
 * escreve a observação daquele dia (ObservacaoDoDia).
 */
export default function ObservacaoCliente({ clienteId, acrescentar, onSalvo, onVoltar, soLer }: {
  clienteId: string
  /** texto que a van mandou: abre já editando, no fim da observação que existe */
  acrescentar?: string
  onSalvo?: (texto: string | null) => void
  onVoltar?: () => void
  soLer?: boolean
}) {
  const [atual, setAtual] = useState<string | null | undefined>(undefined)
  const [texto, setTexto] = useState<string | null>(null)
  const [erro, setErro] = useState<string | null>(null)
  const [salvando, setSalvando] = useState(false)

  useEffect(() => {
    let vivo = true
    setAtual(undefined)
    setTexto(null)
    setErro(null)
    Promise.resolve().then(() => lerObservacaoCliente(clienteId)).then(
      (o) => {
        if (!vivo) return
        setAtual(o)
        if (acrescentar) setTexto([o?.trim(), acrescentar.trim()].filter(Boolean).join('\n'))
      },
      (e: Error) => { if (vivo) setErro(e.message) },
    )
    return () => { vivo = false }
  }, [clienteId, acrescentar])

  async function gravar(): Promise<string | null> {
    if (texto === null) return atual ?? null
    const novo = texto.trim() || null
    if (novo !== (atual?.trim() || null)) await salvarObservacaoCliente(clienteId, novo)
    setAtual(novo)
    setTexto(null)
    return novo
  }

  async function salvar() {
    setSalvando(true)
    setErro(null)
    try {
      const novo = await gravar()
      onSalvo?.(novo)
    } catch (e) {
      setErro((e as Error).message)
    } finally {
      setSalvando(false)
    }
  }

  const aviso = erro && <p role="alert" className="text-sm text-erro font-semibold">{erro}</p>
  if (atual === undefined) return aviso || null
  if (texto !== null) {
    return (
      <div className="rounded-xl bg-aviso p-3 flex flex-col gap-2">
        <label className="flex flex-col gap-1 font-semibold">
          Observação do cliente
          <textarea className="campo py-2" rows={3} value={texto} placeholder="portaria, interfone, vaga…" onChange={(e) => setTexto(e.target.value)} />
        </label>
        <p className="text-sm text-suave">A van vê em todo atendimento.</p>
        {aviso}
        <div className="flex gap-2">
          <Botao disabled={salvando} onClick={() => void salvar()}>{salvando ? 'Salvando…' : 'Salvar observação'}</Botao>
          <Botao variante="voltar" onClick={() => { setTexto(null); setErro(null); onVoltar?.() }}>Voltar</Botao>
        </div>
      </div>
    )
  }
  if (soLer) {
    return atual?.trim() ? (
      <section aria-label="Observação do cliente" className="rounded-xl bg-aviso px-3 pt-2">
        <p className="font-semibold">Observação do cliente</p>
        <p className="whitespace-pre-line">{atual}</p>
        {/* outra aba: não perde o que já preencheu aqui */}
        <Link to={`/admin/clientes/${clienteId}`} target="_blank" className="min-h-11 inline-flex items-center text-sm underline text-escuro!">Mudar no cadastro</Link>
      </section>
    ) : aviso || null
  }
  const abrir = () => setTexto(atual ?? '')
  return (
    <>
      {aviso}
      {atual?.trim() ? (
        <section aria-label="Observação do cliente" className="rounded-xl bg-aviso px-3 pt-2">
          <p className="font-semibold">Observação do cliente</p>
          <p className="whitespace-pre-line">{atual}</p>
          <button type="button" className="min-h-11 text-sm underline" onClick={abrir}>Mudar</button>
        </section>
      ) : (
        <button type="button" className="self-start min-h-11 text-sm underline" onClick={abrir}>+ Observação do cliente</button>
      )}
    </>
  )
}
