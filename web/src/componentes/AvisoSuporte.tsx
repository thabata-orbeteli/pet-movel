import { useEffect, useState } from 'react'
import { Link } from 'react-router'
import { assinarSuporte, listarSuporteHoje } from '../dados/painel'
import { avisoTocaSom } from '../lib/sino'
import { destravarNoPrimeiroToque, destravarSom, somLiberado, tocarAviso } from '../lib/somAviso'
import { adicionarSuporte, marcarSuporteVisto, suporteDosAtendimentos, useSuporteAberto, type Novidade } from '../lib/suporte'
import { useHoje } from '../lib/useHoje'

/** Enquanto houver aviso sem "Visto", o som repete a cada 30 segundos. */
export const REPETIR_SOM_MS = 30_000
/** Conferida dos atendimentos de hoje (espera passou do tempo; e o que o tempo real perdeu). */
export const CONFERIR_MS = 60_000

/** Evento que avisa as telas abertas (Painel) para recarregar quando chega algo da van. */
export const EVENTO_NOVIDADE = 'pet:novidade-van'

/** Notificação do sistema (fora da aba), se o Carlos deixar. */
function avisarNavegador(n: Novidade) {
  if (typeof Notification === 'undefined' || Notification.permission !== 'granted') return
  try {
    new Notification('Pet Móvel', { body: n.texto, tag: n.chave })
  } catch {
    // alguns aparelhos só mostram notificação pelo service worker: fica a faixa na tela e o som
  }
}

/** Junta o que chegou; o que é novo toca o som e avisa fora da aba. */
function receber(lista: Novidade[], aoTocar: () => void) {
  const novas = adicionarSuporte(lista.filter((n) => avisoTocaSom(n.tipo)))
  if (!novas.length) return
  if (tocarAviso()) aoTocar()
  novas.forEach(avisarNavegador)
}

/**
 * Thábata 19/12 (item 9): pedido de suporte da van aparece e toca som em QUALQUER tela do admin, não só no
 * Painel ou na Agenda. Fica fixo no topo e o som repete até o Carlos marcar "Visto" (aqui ou no cartão da Agenda).
 * Limites do navegador: só com o app aberto (pode estar em outra aba) e o som só depois do primeiro clique.
 */
export default function AvisoSuporte() {
  const hoje = useHoje()
  const abertos = useSuporteAberto()
  const [liberado, setLiberado] = useState(somLiberado)
  const [permissao, setPermissao] = useState(typeof Notification === 'undefined' ? 'denied' : Notification.permission)
  const marcarLiberado = () => setLiberado(true)

  useEffect(() => destravarNoPrimeiroToque(marcarLiberado), [])

  useEffect(() => assinarSuporte(hoje, (n) => {
    window.dispatchEvent(new CustomEvent(EVENTO_NOVIDADE))
    receber([n], marcarLiberado)
  }), [hoje])

  useEffect(() => {
    let vivo = true
    const conferir = () => {
      listarSuporteHoje(hoje).then(
        ({ lista, minutos }) => { if (vivo) receber(suporteDosAtendimentos(lista, minutos, Date.now()), marcarLiberado) },
        () => { /* sem rede: tenta no próximo minuto */ },
      )
    }
    conferir()
    const t = setInterval(conferir, CONFERIR_MS)
    return () => { vivo = false; clearInterval(t) }
  }, [hoje])

  const aberto = abertos.length > 0
  useEffect(() => {
    if (!aberto) return
    const t = setInterval(() => { tocarAviso() }, REPETIR_SOM_MS)
    return () => clearInterval(t)
  }, [aberto])

  useEffect(() => {
    const limpo = document.title.replace(/^\(\d+\) /, '')
    document.title = aberto ? `(${abertos.length}) ${limpo}` : limpo
  }, [aberto, abertos.length])

  if (!aberto) return null
  return (
    <section role="alert" aria-label="A van pediu suporte"
      className="sticky top-0 z-40 border-b-4 border-erro bg-erro-fundo px-4 sm:px-6 py-3 flex flex-col gap-2 shadow-lg">
      <h2 className="font-titulo font-bold text-xl uppercase text-erro">
        {abertos.length === 1 ? 'Chegou agora' : `Chegaram ${abertos.length} avisos`}
      </h2>
      <ul className="flex flex-col gap-1">
        {abertos.slice(0, 5).map((n) => <li key={n.chave}>{n.texto}</li>)}
      </ul>
      <div className="flex flex-wrap items-center gap-2">
        <Link className="botao-secundario min-h-11 inline-flex items-center no-underline" to="/admin">Abrir a agenda</Link>
        <button type="button" className="botao-principal min-h-11" onClick={() => marcarSuporteVisto()}>Visto</button>
        {!liberado && (
          <button type="button" className="botao-secundario min-h-11"
            onClick={() => { destravarSom(); setTimeout(() => { if (tocarAviso()) setLiberado(true) }, 50) }}>
            🔇 Ligar o som
          </button>
        )}
        {permissao === 'default' && (
          <button type="button" className="underline min-h-11"
            onClick={() => void Notification.requestPermission().then(setPermissao)}>
            Avisar também fora do navegador
          </button>
        )}
      </div>
    </section>
  )
}
