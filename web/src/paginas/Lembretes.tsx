import { useRef, useState } from 'react'
import LinkCadastro from '../componentes/LinkCadastro'
import { Link, useSearchParams } from 'react-router'
import { useCarregar } from '../componentes/Carregavel'
import { carregarLembretes, proximoDiaDosLembretes } from '../dados/lembretes'
import { formatarWhatsApp } from '../lib/formatos'
import { dataCurta, diaDaSemana, linkWhatsApp, type Lembrete } from '../lib/lembretes'
import { somarDias } from '../lib/planejamento'
import { hojeISO } from '../lib/prestadores'

const chaveAbertos = (dia: string) => `lembretes-abertos-${dia}`

function lerAbertos(dia: string): string[] {
  try {
    const v: unknown = JSON.parse(localStorage.getItem(chaveAbertos(dia)) ?? '[]')
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : []
  } catch {
    return []
  }
}

function guardarAbertos(dia: string, ids: string[]) {
  try {
    localStorage.setItem(chaveAbertos(dia), JSON.stringify(ids))
  } catch {
    // sem armazenamento: vale só enquanto a tela está aberta
  }
}

function Item({ l, dia, aberto, texto, onTexto, onAbrir, refLink }: {
  l: Lembrete
  dia: string
  aberto: boolean
  texto: string
  onTexto: (t: string) => void
  onAbrir: () => void
  refLink: (el: HTMLAnchorElement | null) => void
}) {
  const id = `msg-${dia}-${l.clienteId}`
  return (
    <li>
      <article aria-label={`Lembrete de ${l.clienteNome}`} className={`rounded-xl border p-3 flex flex-col gap-2 ${aberto ? 'bg-verde-claro border-borda' : 'bg-white border-borda'}`}>
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <div>
            <h2 className="text-lg font-bold">{l.clienteNome}</h2>
            <p className="text-sm text-suave">{l.contatoNome} · {formatarWhatsApp(l.whatsapp)} · {l.vanNome}</p>
          </div>
          {aberto && <span className="text-xs font-semibold px-2 py-0.5 rounded-full bg-verde-fundo text-verde">✓ aberto</span>}
        </div>
        <label htmlFor={id} className="sr-only">Mensagem para {l.clienteNome}</label>
        <textarea id={id} className="campo min-h-32" rows={6} value={texto} onChange={(e) => onTexto(e.target.value)} />
        <a
          ref={refLink}
          href={linkWhatsApp(l.whatsapp, texto)}
          target="_blank"
          rel="noopener"
          onClick={onAbrir}
          className="botao-principal no-underline self-start min-h-11 inline-flex items-center"
        >
          Abrir WhatsApp
        </a>
      </article>
    </li>
  )
}

export default function Lembretes() {
  const [params] = useSearchParams()
  const valida = (v: string | null) => (v && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : null)
  // ?dia=… abre aquele dia; sem ele, o próximo dia com atendimento depois de ?depois=… (ou de hoje)
  const pedido = valida(params.get('dia'))
  const depois = valida(params.get('depois')) ?? hojeISO()
  const chave = pedido ?? `depois:${depois}`
  const { dados, erro } = useCarregar(
    async () => carregarLembretes(pedido ?? (await proximoDiaDosLembretes(depois))),
    chave,
  )
  const dia = dados?.dia ?? pedido ?? somarDias(depois, 1)
  const doDia = dados && (pedido ? dados.dia === pedido : true) ? dados : null

  const [abertosPorDia, setAbertosPorDia] = useState<Record<string, string[]>>({})
  const abertos = abertosPorDia[dia] ?? lerAbertos(dia)
  const [textos, setTextos] = useState<Record<string, string>>({})
  const links = useRef(new Map<string, HTMLAnchorElement>())

  const textoDe = (l: Lembrete) => textos[`${dia}|${l.clienteId}`] ?? l.texto

  function abrir(lista: Lembrete[], indice: number) {
    const id = lista[indice].clienteId
    const novos = abertos.includes(id) ? abertos : [...abertos, id]
    setAbertosPorDia({ ...abertosPorDia, [dia]: novos })
    guardarAbertos(dia, novos)
    const proximo = [...lista.slice(indice + 1), ...lista.slice(0, indice)].find((x) => !novos.includes(x.clienteId))
    if (proximo) links.current.get(proximo.clienteId)?.focus()
  }

  const lista = doDia?.lembretes ?? []
  const nAbertos = lista.filter((l) => abertos.includes(l.clienteId)).length

  return (
    <div className="flex flex-col flex-1 min-w-0">
      <header className="bg-white border-b border-borda px-4 sm:px-6 py-3 flex flex-wrap items-center justify-between gap-3">
        <div>
          <Link to={`/admin?dia=${dia}`} className="text-sm">← Agenda</Link>
          <h1 className="text-2xl font-bold leading-tight">Lembretes de {dataCurta(dia)} ({diaDaSemana(dia)})</h1>
        </div>
        {doDia && lista.length > 0 && (
          <p role="status" className="font-semibold">{nAbertos} de {lista.length} abertos</p>
        )}
      </header>

      {erro && <p role="alert" className="mx-4 sm:mx-6 mt-3 rounded-xl bg-aviso p-3 text-erro font-semibold">{erro}</p>}
      {!doDia && !erro && <p className="px-4 sm:px-6 py-4 text-suave">Carregando…</p>}

      {doDia && (
        <main className="px-4 sm:px-6 py-4 flex flex-col gap-4 max-w-3xl">
          <p className="text-sm text-suave">
            O envio é manual: confira o texto, aperte “Abrir WhatsApp” e mande a mensagem. Nada é gravado no sistema.
          </p>
          {lista.length === 0 && doDia.pendencias.length === 0 && (
            <p className="text-suave">Nenhum atendimento para esse dia.</p>
          )}
          <ol className="list-none m-0 p-0 flex flex-col gap-3">
            {lista.map((l, i) => (
              <Item
                key={l.clienteId}
                l={l}
                dia={dia}
                aberto={abertos.includes(l.clienteId)}
                texto={textoDe(l)}
                onTexto={(t) => setTextos({ ...textos, [`${dia}|${l.clienteId}`]: t })}
                onAbrir={() => abrir(lista, i)}
                refLink={(el) => {
                  if (el) links.current.set(l.clienteId, el)
                  else links.current.delete(l.clienteId)
                }}
              />
            ))}
          </ol>
          {doDia.pendencias.length > 0 && (
            <section aria-label="Pendências" className="flex flex-col gap-2">
              <h2 className="text-lg font-bold">Pendências ({doDia.pendencias.length})</h2>
              <ul className="list-none m-0 p-0 flex flex-col gap-2">
                {doDia.pendencias.map((p) => (
                  <li key={p.clienteId} className="rounded-xl bg-aviso px-3 py-2 flex flex-wrap justify-between gap-2">
                    <span><strong>{p.clienteNome}</strong>: {p.motivo}</span>
                    <LinkCadastro clienteId={p.clienteId} className="min-h-11 inline-flex items-center underline">Abrir cadastro</LinkCadastro>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </main>
      )}
    </div>
  )
}
