import { useEffect, useState } from 'react'
import { listarObservacoesEquipe, type ObservacaoEquipe } from '../dados/clientes'

/** '2026-12-19' → '19/12/26' */
const dataCurta = (d: string) => `${d.slice(8, 10)}/${d.slice(5, 7)}/${d.slice(2, 4)}`

/**
 * Tata 19/12: histórico das observações que a equipe da van deixou para o cliente (recado da finalização e
 * anotação no pet), por dia. Aparece na ficha do cliente e no relatório do cliente (no período escolhido).
 */
export default function ObservacoesEquipe({ clienteId, desde, ate, titulo }: { clienteId: string; desde?: string; ate?: string; titulo?: string }) {
  const [lista, setLista] = useState<ObservacaoEquipe[] | null>(null)
  const [erro, setErro] = useState<string | null>(null)
  useEffect(() => {
    let vivo = true
    new Promise<ObservacaoEquipe[]>((ok) => ok(listarObservacoesEquipe(clienteId, desde, ate))).then(
      (l) => { if (vivo) { setLista(l); setErro(null) } },
      (e: Error) => { if (vivo) setErro(e.message) },
    )
    return () => { vivo = false }
  }, [clienteId, desde, ate])
  return (
    <section aria-label="Observações da equipe" className="flex flex-col gap-2">
      {titulo && <h2 className="font-titulo font-bold text-xl uppercase">{titulo}</h2>}
      {erro && <p role="alert" className="text-erro">{erro}</p>}
      {!lista && !erro && <p className="text-suave">Carregando…</p>}
      {lista && lista.length === 0 && <p className="text-suave">Nenhuma observação da equipe{desde ? ' neste período' : ''}.</p>}
      {lista && lista.length > 0 && (
        <ul className="list-none m-0 p-0 flex flex-col gap-1 text-sm">
          {lista.map((o) => (
            <li key={o.id} className="border-b border-borda py-1">
              <span className="font-semibold">{dataCurta(o.data)}</span>
              {' · '}{o.origem === 'pet' ? `Anotação no pet${o.pet ? ` ${o.pet.nome}` : ''}` : 'Recado da equipe'}: {o.texto}
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}
