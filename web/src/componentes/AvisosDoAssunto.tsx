import { useEffect, useState } from 'react'
import { Link } from 'react-router'
import { assinarAvisos, listarAvisos, marcarAvisoVisto, type AvisoBanco } from '../dados/planejamento'
import { assuntoAviso, linkDoAviso, rotuloVisto, tituloDoGrupo, type AssuntoAviso } from '../lib/sino'

const LINK = 'underline min-h-11 inline-flex items-center'

function Item({ a, onVisto }: { a: AvisoBanco; onVisto: (id: string) => void }) {
  const link = linkDoAviso(a)
  return (
    <li className="flex flex-col gap-1 border-b border-borda pb-2 last:border-0 last:pb-0">
      <span>{a.texto}</span>
      <span className="flex flex-wrap gap-3">
        {link && <Link className={LINK} to={link.para}>{link.rotulo}</Link>}
        <button type="button" className={LINK} onClick={() => onVisto(a.id)}>{rotuloVisto(a.tipo)}</button>
      </span>
    </li>
  )
}

/** Vários avisos do mesmo tipo: uma linha só; a lista abre no toque (Thábata 23/12: 12 avisos ocupavam a tela inteira). */
function Grupo({ avisos, onVisto }: { avisos: AvisoBanco[]; onVisto: (id: string) => void }) {
  const [aberto, setAberto] = useState(false)
  // o primeiro a resolver é o dia mais antigo
  const antigo = [...avisos].sort((x, y) => (x.data ?? '9').localeCompare(y.data ?? '9'))[0]
  const link = linkDoAviso(antigo)
  return (
    <li className="flex flex-col gap-2 border-b border-borda pb-2 last:border-0 last:pb-0">
      <span className="flex flex-wrap items-center justify-between gap-x-4">
        <span className="font-semibold">{tituloDoGrupo(avisos)}</span>
        <span className="flex flex-wrap gap-x-4">
          {link && <Link className={LINK} to={link.para}>{link.rotulo}</Link>}
          <button type="button" className={LINK} aria-expanded={aberto} onClick={() => setAberto((x) => !x)}>
            {aberto ? 'Fechar a lista ▴' : 'Ver a lista ▾'}
          </button>
        </span>
      </span>
      {aberto && (
        <ul className="rolagem flex flex-col gap-2 pl-3 border-l-2 border-amarelo">
          {avisos.map((a) => <Item key={a.id} a={a} onVisto={onVisto} />)}
        </ul>
      )}
    </li>
  )
}

/**
 * Thábata 19/12: os avisos que não são da agenda aparecem no Painel e dentro da tela do assunto (contas em Despesas,
 * ponto em Ponto...). É o mesmo aviso do banco: marcar como visto aqui some do Painel também. Sem aviso, não mostra nada.
 */
export default function AvisosDoAssunto({ assunto, ignorar }: {
  assunto: Exclude<AssuntoAviso, 'agenda'>
  /** tipos que a própria tela já mostra de outro jeito (ex.: o pedido da equipe, que aparece na lista) */
  ignorar?: (tipo: string) => boolean
}) {
  const [avisos, setAvisos] = useState<AvisoBanco[]>([])
  const [erro, setErro] = useState<string | null>(null)
  useEffect(() => {
    let vivo = true
    const carregar = () => {
      new Promise<AvisoBanco[]>((ok) => ok(listarAvisos())).then(
        (l) => { if (vivo) setAvisos((l ?? []).filter((a) => assuntoAviso(a.tipo) === assunto && !ignorar?.(a.tipo))) },
        () => { /* aviso é extra: erro ao carregar não atrapalha a tela */ },
      )
    }
    carregar()
    // resolvido aqui mesmo ou em outra tela, o aviso sai na hora (Thábata 23/12)
    const parar = assinarAvisos?.(carregar)
    return () => { vivo = false; parar?.() }
  }, [assunto, ignorar])
  async function visto(id: string) {
    try {
      await marcarAvisoVisto(id)
      setAvisos((l) => l.filter((a) => a.id !== id))
    } catch (e) {
      setErro((e as Error).message)
    }
  }
  if (!avisos.length) return null
  const tipos = [...new Set(avisos.map((a) => a.tipo))]
  return (
    <section aria-label="Avisos desta tela" className="rounded-xl border border-amarelo bg-aviso px-3 py-2 flex flex-col gap-1">
      <h2 className="font-titulo font-bold uppercase">Avisos ({avisos.length})</h2>
      {erro && <p role="alert" className="text-sm text-erro">{erro}</p>}
      <ul className="flex flex-col gap-2 text-sm list-none m-0 p-0">
        {tipos.map((tipo) => {
          const doTipo = avisos.filter((a) => a.tipo === tipo)
          return doTipo.length === 1
            ? <Item key={doTipo[0].id} a={doTipo[0]} onVisto={(id) => void visto(id)} />
            : <Grupo key={tipo} avisos={doTipo} onVisto={(id) => void visto(id)} />
        })}
      </ul>
    </section>
  )
}
