import { useSyncExternalStore } from 'react'
import { EVENTO_NOVIDADE } from './useAtualizar'

/**
 * Tem internet? (Thábata 23/12: faixa nas telas do Carlos.) O navegador só sabe dizer que o celular está sem rede;
 * com sinal fraco ele jura que está tudo bem. Por isso vale também o último pedido ao banco: falhou de rede = caiu,
 * respondeu qualquer coisa = voltou. Enquanto está fora, confere sozinho a cada 15 segundos.
 */
const CONFERIR_MS = 15_000
let falhou = false
let relogio: ReturnType<typeof setInterval> | undefined
let ultimoPedido: (() => Promise<unknown>) | null = null
const ouvintes = new Set<() => void>()

export const semInternet = () => falhou || (typeof navigator !== 'undefined' && navigator.onLine === false)

/**
 * Telas da van com cópia guardada no celular: sem rede nenhuma, nem tenta. Depois de 1 h sem sinal o acesso precisa ser
 * renovado e o supabase-js insiste por ~25 s antes de desistir; nesse tempo a lista ficava em branco (teste de 23/12).
 */
export function exigirRede(): void {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) throw new Error('Sem conexão com a internet. Tente de novo.')
}

function mudar(novo: boolean) {
  if (novo === falhou) return
  falhou = novo
  clearInterval(relogio)
  if (falhou) relogio = setInterval(conferir, CONFERIR_MS)
  // voltou: as telas abertas buscam o que perderam
  else window.dispatchEvent(new Event(EVENTO_NOVIDADE))
  for (const o of ouvintes) o()
}
function conferir() {
  void ultimoPedido?.().then(() => mudar(false), () => { /* segue fora */ })
}

/** O fetch do banco, anotando se a rede respondeu. O pedido cancelado pela própria tela não conta como queda. */
export function vigiarFetch(url: string, chave: string, buscar: typeof fetch = (...a) => fetch(...a)): typeof fetch {
  ultimoPedido = () => buscar(`${url}/auth/v1/health`, { headers: { apikey: chave }, cache: 'no-store' })
  return async (...args) => {
    try {
      const r = await buscar(...args)
      mudar(false)
      return r
    } catch (e) {
      if ((e as Error)?.name !== 'AbortError') mudar(true)
      throw e
    }
  }
}

function assinar(aoMudar: () => void) {
  const voltou = () => { conferir(); aoMudar() }
  const caiu = () => { mudar(true); aoMudar() }
  ouvintes.add(aoMudar)
  window.addEventListener('online', voltou)
  window.addEventListener('offline', caiu)
  return () => {
    ouvintes.delete(aoMudar)
    window.removeEventListener('online', voltou)
    window.removeEventListener('offline', caiu)
  }
}
export const useSemInternet = () => useSyncExternalStore(assinar, semInternet)
