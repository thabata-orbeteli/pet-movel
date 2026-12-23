import type { AtendimentoDia } from '../lib/planejamento'
import { horaCurta } from '../lib/van'
import FotosAtendimento from './FotosAtendimento'

/**
 * U119: as observações da equipe num lugar só do card, uma linha por envio (hora, texto e fotos). Foto sem observação
 * (as de antes) fica no fim. O recado marcado como "Problema" (antigo) continua destacado, sem repetir o texto.
 */
export default function ObservacoesAtendimento({ a }: { a: Pick<AtendimentoDia, 'recado_equipe' | 'recado_problema' | 'observacoes' | 'fotos'> }) {
  const fotos = a.fotos ?? []
  const lista = (a.observacoes ?? [])
    .filter((o) => o.origem === 'recado' && !(a.recado_problema && o.texto === a.recado_equipe))
    .sort((x, y) => x.hora.localeCompare(y.hora))
  const doRecado = (id: string) => fotos.filter((f) => f.observacao_id === id).map((f) => f.foto)
  const soltas = fotos.filter((f) => !lista.some((o) => o.id === f.observacao_id)).map((f) => f.foto)
  return (
    <>
      {a.recado_problema && (
        <p role="alert" className="text-sm font-bold rounded-lg px-2 py-1 bg-erro-fundo text-erro border border-erro">
          Problema{a.recado_equipe ? `: ${a.recado_equipe}` : ' (a equipe não deixou recado)'}
        </p>
      )}
      {lista.length > 0 && (
        <ul aria-label="Observações da equipe" className="list-none m-0 text-sm bg-aviso rounded-lg px-2 py-1 flex flex-col gap-1">
          {lista.map((o) => (
            <li key={o.id} className="flex flex-col gap-1">
              <span><strong>{horaCurta(o.hora)}</strong> {o.texto}</span>
              <FotosAtendimento caminhos={doRecado(o.id)} />
            </li>
          ))}
        </ul>
      )}
      <FotosAtendimento caminhos={soltas} />
    </>
  )
}
