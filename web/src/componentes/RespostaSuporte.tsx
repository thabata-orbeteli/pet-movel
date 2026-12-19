import { useState } from 'react'
import { responderSuporte } from '../dados/planejamento'
import { horaCurta } from '../lib/planejamento'
import { marcarSuporteVisto, respostasSuporte } from '../lib/suporte'
import Botao from './Botao'

const ESCREVER = '__escrever__'

/**
 * Tata 19/12: no card do atendimento com Suporte, o Carlos escolhe a resposta na lista (ou escreve) e manda para
 * a van, que vê no próprio card. Mandar também para o som deste atendimento.
 */
export default function RespostaSuporte({ atendimentoId, motivo, zonaAzul, ultima, ultimaEm }: {
  atendimentoId: string
  motivo: string | null | undefined
  zonaAzul: boolean
  ultima?: string | null
  ultimaEm?: string | null
}) {
  const opcoes = respostasSuporte(motivo, zonaAzul)
  const [escolha, setEscolha] = useState('')
  const [texto, setTexto] = useState('')
  const [enviando, setEnviando] = useState(false)
  const [erro, setErro] = useState<string | null>(null)
  const [enviada, setEnviada] = useState<{ texto: string; em: string } | null>(null)
  const resposta = escolha === ESCREVER ? texto.trim() : escolha
  const mostrada = enviada ?? (ultima && ultimaEm ? { texto: ultima, em: ultimaEm } : null)

  async function enviar() {
    if (!resposta) return
    setEnviando(true)
    setErro(null)
    try {
      await responderSuporte(atendimentoId, resposta)
      setEnviada({ texto: resposta, em: new Date().toISOString() })
      setEscolha('')
      setTexto('')
      marcarSuporteVisto(atendimentoId)
    } catch (e) {
      setErro((e as Error).message)
    } finally {
      setEnviando(false)
    }
  }

  return (
    <div className="flex flex-col gap-1 text-sm" aria-label="Responder à van" role="group">
      {mostrada && <p className="font-semibold text-verde">Você respondeu às {horaCurta(mostrada.em)}: {mostrada.texto}</p>}
      <div className="flex flex-wrap items-center gap-2">
        <label className="sr-only" htmlFor={`resposta-${atendimentoId}`}>Resposta para a van</label>
        <select id={`resposta-${atendimentoId}`} className="campo flex-1 min-w-40" value={escolha} onChange={(e) => setEscolha(e.target.value)}>
          <option value="">Responder à van…</option>
          {opcoes.map((o) => <option key={o} value={o}>{o}</option>)}
          <option value={ESCREVER}>Escrever resposta</option>
        </select>
        <Botao className="text-sm" disabled={!resposta || enviando} onClick={() => void enviar()}>Enviar</Botao>
      </div>
      {escolha === ESCREVER && (
        <input className="campo" maxLength={300} placeholder="Escreva a resposta" aria-label="Escreva a resposta"
          value={texto} onChange={(e) => setTexto(e.target.value)} />
      )}
      {erro && <p role="alert" className="text-erro">{erro}</p>}
    </div>
  )
}
