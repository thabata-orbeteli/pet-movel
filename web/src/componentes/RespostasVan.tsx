import { useEffect, useState } from 'react'
import { filaDaVan } from '../lib/fila'
import { alterarRespostas, lerRespostas, textoDaResposta, type RespostaVan } from '../lib/respostasVan'
import Botao from './Botao'

const juntar = (a: RespostaVan[], b: RespostaVan[]) => [...a, ...b.filter((x) => !a.some((y) => y.id === x.id))]

/**
 * Topo do app da van (R37): respostas do banco que a equipe precisa ver, guardadas no celular até o "Ok".
 * Fica no layout, então aparece em "Hoje", "Caixa" e "Ponto", mesmo quando a ação foi entregue atrasada.
 */
export default function RespostasVan() {
  const [lista, setLista] = useState<RespostaVan[]>([])

  useEffect(() => {
    let vivo = true
    void lerRespostas().then((guardadas) => { if (vivo) setLista((atual) => juntar(guardadas, atual)) })
    return () => { vivo = false }
  }, [])

  useEffect(() => {
    const fila = filaDaVan()
    if (!fila) return
    return fila.aoEntregar((acao, resposta, aviso) => {
      const texto = textoDaResposta(acao, resposta, aviso)
      if (!texto) return
      const nova: RespostaVan = { id: acao.id, texto, hora: new Date().toISOString() }
      setLista((atual) => juntar(atual, [nova]))
      void alterarRespostas((guardadas) => juntar(guardadas, [nova]))
    })
  }, [])

  async function ok(id: string) {
    setLista((atual) => atual.filter((r) => r.id !== id))
    await alterarRespostas((guardadas) => guardadas.filter((r) => r.id !== id))
  }

  if (lista.length === 0) return null
  return (
    <section aria-label="Avisos para a equipe" className="px-4 pt-3 flex flex-col gap-2">
      {lista.map((r) => (
        <div key={r.id} role="status" className="rounded-lg bg-aviso p-3 flex items-center justify-between gap-3">
          <p className="font-bold">{r.texto}</p>
          <Botao onClick={() => void ok(r.id)} aria-label={`Ok: ${r.texto}`}>Ok</Botao>
        </div>
      ))}
    </section>
  )
}
