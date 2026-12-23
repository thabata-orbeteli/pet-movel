import { useState } from 'react'
import { responderSuporte } from '../dados/planejamento'
import { opcaoAviso, type TipoAvisoVan } from '../lib/avisosVan'
import { marcarSuporteVisto } from '../lib/suporte'
import Botao from './Botao'

/**
 * U119: respostas de um toque ao que a van pediu (cartão da Agenda e faixa do topo). A van vê a resposta no card dela
 * e o pedido fecha nos dois lados.
 */
export default function RespostaSuporte({ atendimentoId, tipo }: { atendimentoId: string; tipo: TipoAvisoVan }) {
  const { rotulo, respostas } = opcaoAviso(tipo)
  const [enviando, setEnviando] = useState(false)
  const [erro, setErro] = useState<string | null>(null)
  if (!respostas.length) return null

  async function enviar(resposta: string) {
    setEnviando(true)
    setErro(null)
    try {
      await responderSuporte(atendimentoId, resposta, tipo)
      marcarSuporteVisto(atendimentoId, tipo)
    } catch (e) {
      setErro((e as Error).message)
    } finally {
      setEnviando(false)
    }
  }

  return (
    <div className="flex flex-col gap-1 text-sm" aria-label={`Responder à van: ${rotulo}`} role="group">
      <div className="flex flex-wrap items-center gap-2">
        {respostas.map((r) => (
          <Botao key={r} variante="secundario" className="text-sm" disabled={enviando} onClick={() => void enviar(r)}>{r}</Botao>
        ))}
      </div>
      {erro && <p role="alert" className="text-erro">{erro}</p>}
    </div>
  )
}
