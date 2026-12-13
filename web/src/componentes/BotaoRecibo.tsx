import { useState } from 'react'
import Botao from './Botao'
import { gerarReciboDistribuicao } from '../dados/retirada'
import { formatarReais } from '../lib/formatos'
import { arquivoRecibo, numeroRecibo, pdfRecibo } from '../lib/reciboDistribuicao'

/** Baixa o PDF do recibo de distribuição de lucros do sócio no mês (U34). */
export default function BotaoRecibo({ mes, socioId, nome }: { mes: string; socioId: string; nome: string }) {
  const [msg, setMsg] = useState<{ texto: string; erro: boolean } | null>(null)
  const [gerando, setGerando] = useState(false)

  async function baixar() {
    setGerando(true)
    setMsg(null)
    try {
      const r = await gerarReciboDistribuicao(mes, socioId)
      const url = URL.createObjectURL(new Blob([pdfRecibo(r) as BlobPart], { type: 'application/pdf' }))
      const a = document.createElement('a')
      a.href = url
      a.download = arquivoRecibo(r)
      a.click()
      setTimeout(() => URL.revokeObjectURL(url), 10_000)
      setMsg(r.anterior
        ? { texto: `O valor mudou: recibo novo nº ${numeroRecibo(r.numero)} (${formatarReais(r.valor)}). O nº ${numeroRecibo(r.anterior.numero)} `
            + `(${formatarReais(r.anterior.valor)}) não vale mais: avise o contador.`, erro: false }
        : { texto: `Recibo nº ${numeroRecibo(r.numero)} baixado.`, erro: false })
    } catch (e) {
      setMsg({ texto: (e as Error).message, erro: true })
    } finally {
      setGerando(false)
    }
  }

  return (
    <div className="flex flex-col gap-1">
      <Botao variante="secundario" onClick={baixar} disabled={gerando}>Recibo de distribuição (PDF) · {nome}</Botao>
      {msg && <p role={msg.erro ? 'alert' : 'status'} className={`text-sm ${msg.erro ? 'text-erro font-semibold' : ''}`}>{msg.texto}</p>}
    </div>
  )
}
