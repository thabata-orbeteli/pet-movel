import { useEffect, useState } from 'react'
import { Link } from 'react-router'
import { assinarSuporte, listarSuporteHoje } from '../dados/painel'
import { opcaoDoAviso } from '../lib/avisosVan'
import { avisoMostraFaixa, avisoTocaSom } from '../lib/sino'
import { destravarNoPrimeiroToque, tocarAviso } from '../lib/somAviso'
import { adicionarSuporte, chaveAvisar, chaveEspera, fecharSuporte, suporteAberto, suporteDosAtendimentos, useSuporteAberto, type Novidade } from '../lib/suporte'
import { useHoje } from '../lib/useHoje'
import RespostaSuporte from './RespostaSuporte'

/** Enquanto houver pedido com som sem resposta nem "Visto", o som repete a cada 30 segundos. */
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

/** Junta o que chegou; o que é novo avisa fora da aba e, se for de tocar, toca o som. */
function receber(lista: Novidade[]) {
  const novas = adicionarSuporte(lista.filter((n) => avisoMostraFaixa(n.tipo)))
  if (novas.some((n) => avisoTocaSom(n.tipo))) tocarAviso()
  novas.forEach(avisarNavegador)
}

/**
 * Thábata 19 e 23/12: o que a van manda pelo "Avisar" aparece em QUALQUER tela do admin, com a borda da tela piscando.
 * "Chamar o cliente" e "Zona azul" tocam som, que repete até o Carlos responder (um toque, aqui ou no cartão da
 * Agenda) ou marcar "Visto". A observação só pisca, sem som.
 * Limites do navegador: só com o app aberto (pode estar em outra aba) e o som só depois do primeiro clique.
 */
export default function AvisoSuporte() {
  const hoje = useHoje()
  const abertos = useSuporteAberto()
  const [permissao, setPermissao] = useState(typeof Notification === 'undefined' ? 'denied' : Notification.permission)

  useEffect(() => destravarNoPrimeiroToque(), [])

  useEffect(() => {
    let vivo = true
    const conferir = () => {
      const antes = new Set(suporteAberto().map((n) => n.chave))
      listarSuporteHoje(hoje).then(
        ({ lista, avisos, minutos }) => {
          if (!vivo) return
          // respondido ou resolvido em outro aparelho: sai daqui também (só o que já estava aberto antes de perguntar)
          const emAberto = new Set([...avisos.map((n) => n.chave),
            ...lista.filter((a) => a.alerta_em && !a.alerta_respondido_em).flatMap((a) => [chaveAvisar(a.id, a.alerta_em!), chaveEspera(a.id, a.alerta_em!)])])
          fecharSuporte((n) => antes.has(n.chave) && !emAberto.has(n.chave))
          receber([...suporteDosAtendimentos(lista, minutos, Date.now()), ...avisos])
        },
        () => { /* sem rede: tenta no próximo minuto */ },
      )
    }
    const parar = assinarSuporte(hoje, (n) => {
      window.dispatchEvent(new CustomEvent(EVENTO_NOVIDADE))
      receber([n])
      // o tempo real não traz o nome da van nem do cliente: a conferida completa o texto
      if (n.tipo === 'avisar_carlos') conferir()
    }, fecharSuporte)
    conferir()
    const t = setInterval(conferir, CONFERIR_MS)
    return () => { vivo = false; parar(); clearInterval(t) }
  }, [hoje])

  const aberto = abertos.length > 0
  const comSom = abertos.some((n) => avisoTocaSom(n.tipo))
  useEffect(() => {
    if (!comSom) return
    const t = setInterval(() => { tocarAviso() }, REPETIR_SOM_MS)
    return () => clearInterval(t)
  }, [comSom])

  useEffect(() => {
    const limpo = document.title.replace(/^\(\d+\) /, '')
    document.title = aberto ? `(${abertos.length}) ${limpo}` : limpo
  }, [aberto, abertos.length])

  if (!aberto) return null
  // a espera que passou do tempo é o mesmo pedido: uma linha só, com um grupo de respostas
  const linhas = abertos.filter((n) => n.tipo !== 'avisar_carlos' || !abertos.some((x) => x.tipo === 'espera' && x.atendimentoId === n.atendimentoId))
    .sort((x, y) => Number(avisoTocaSom(y.tipo)) - Number(avisoTocaSom(x.tipo)))
  const visiveis = linhas.slice(0, 5)
  // "Visto" fecha só o que está na tela (os outros sobem no lugar)
  const visto = () => fecharSuporte((n) => visiveis.some((v) => v.chave === n.chave || (v.tipo === 'espera' && n.tipo === 'avisar_carlos' && v.atendimentoId === n.atendimentoId)))
  return (
    <>
      <div aria-hidden="true" className={`fixed inset-0 z-50 pointer-events-none border-8 motion-safe:animate-pulse ${comSom ? 'border-erro' : 'border-amarelo'}`} />
      <section role="alert" aria-label="Avisos da van"
        className={`sticky top-0 z-40 border-b-4 px-4 sm:px-6 py-3 flex flex-col gap-2 shadow-lg ${comSom ? 'border-erro bg-erro-fundo' : 'border-amarelo bg-aviso'}`}>
        <h2 className={`font-titulo font-bold text-xl uppercase ${comSom ? 'text-erro' : ''}`}>
          {linhas.length > 1 ? `Chegaram ${linhas.length} avisos` : comSom ? 'A van está chamando' : 'Chegou recado'}
        </h2>
        <ul className="flex flex-col gap-2">
          {visiveis.map((n) => {
            const opcao = opcaoDoAviso(n.tipo)
            return (
              <li key={n.chave} className="flex flex-wrap items-center gap-x-3 gap-y-1">
                <span>{n.texto}</span>
                {opcao && n.atendimentoId && <RespostaSuporte atendimentoId={n.atendimentoId} tipo={opcao.tipo} />}
              </li>
            )
          })}
        </ul>
        <div className="flex flex-wrap items-center gap-3">
          <button type="button" className="botao-secundario min-h-11" onClick={visto}>Visto</button>
          <Link className="underline min-h-11 inline-flex items-center" to="/admin">Abrir a agenda</Link>
          {permissao === 'default' && (
            <button type="button" className="underline min-h-11"
              onClick={() => void Notification.requestPermission().then(setPermissao)}>
              Avisar também fora do navegador
            </button>
          )}
        </div>
      </section>
    </>
  )
}
