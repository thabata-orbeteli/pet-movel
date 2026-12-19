import { useEffect, useState } from 'react'
import { Link } from 'react-router'
import { listarAvisos, marcarAvisoVisto, type AvisoBanco } from '../dados/planejamento'
import { assuntoAviso, type AssuntoAviso } from '../lib/sino'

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
    new Promise<AvisoBanco[]>((ok) => ok(listarAvisos())).then(
      (l) => { if (vivo) setAvisos((l ?? []).filter((a) => assuntoAviso(a.tipo) === assunto && !ignorar?.(a.tipo))) },
      () => { /* aviso é extra: erro ao carregar não atrapalha a tela */ },
    )
    return () => { vivo = false }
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
  const link = 'underline min-h-11 inline-flex items-center'
  return (
    <section aria-label="Avisos desta tela" className="rounded-xl border border-amarelo bg-aviso p-3 flex flex-col gap-2">
      <h2 className="font-titulo font-bold uppercase">Avisos ({avisos.length})</h2>
      {erro && <p role="alert" className="text-sm text-erro">{erro}</p>}
      <ul className="flex flex-col gap-2 text-sm list-none m-0 p-0">
        {avisos.map((a) => (
          <li key={a.id} className="flex flex-col gap-1 border-b border-borda pb-2 last:border-0 last:pb-0">
            <span>{a.texto}</span>
            <span className="flex flex-wrap gap-3">
              {a.link && <Link className={link} to={a.link}>Abrir</Link>}
              <button type="button" className={link} onClick={() => void visto(a.id)}>
                {a.tipo.startsWith('parece_') ? 'Está certo' : 'Marcar como visto'}
              </button>
            </span>
          </li>
        ))}
      </ul>
    </section>
  )
}
