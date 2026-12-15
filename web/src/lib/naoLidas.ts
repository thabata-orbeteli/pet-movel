import { useEffect, useSyncExternalStore } from 'react'
import { contarNaoLidas } from '../dados/email'

/** Não lidas por pasta do e-mail da empresa, compartilhadas entre o menu ("E-mail (3)") e a tela de E-mail. */
let atual: Record<string, number> = {}
const ouvintes = new Set<() => void>()

export function definirNaoLidas(m: Record<string, number>) {
  atual = m
  for (const o of ouvintes) o()
}

export function useNaoLidas(): Record<string, number> {
  return useSyncExternalStore((o) => { ouvintes.add(o); return () => { ouvintes.delete(o) } }, () => atual)
}

export async function atualizarNaoLidas() {
  try { definirNaoLidas((await contarNaoLidas()).nao_lidas) } catch { /* e-mail fora do ar ou não configurado: sem número */ }
}

/** No layout do admin: confere ao abrir, a cada 3 minutos com a aba visível e quando a aba volta a ficar visível. */
export function useVigiarNaoLidas(ligado: boolean) {
  useEffect(() => {
    if (!ligado) return
    void atualizarNaoLidas()
    const t = setInterval(() => { if (!document.hidden) void atualizarNaoLidas() }, 180_000)
    const ver = () => { if (!document.hidden) void atualizarNaoLidas() }
    document.addEventListener('visibilitychange', ver)
    return () => { clearInterval(t); document.removeEventListener('visibilitychange', ver) }
  }, [ligado])
}
