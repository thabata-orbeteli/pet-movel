import { useEffect, useState } from 'react'
import { hojeSP } from './van'

/**
 * Data de hoje em Brasília que acompanha a virada do dia (o celular da van fica aberto de um dia para o outro):
 * confere a cada minuto e quando o app volta à tela.
 */
export function useHoje(intervaloMs = 60_000): string {
  const [hoje, setHoje] = useState(() => hojeSP())
  useEffect(() => {
    const conferir = () => setHoje((atual) => { const agora = hojeSP(); return agora === atual ? atual : agora })
    const t = setInterval(conferir, intervaloMs)
    const visivel = () => { if (document.visibilityState === 'visible') conferir() }
    document.addEventListener('visibilitychange', visivel)
    window.addEventListener('focus', conferir)
    return () => { clearInterval(t); document.removeEventListener('visibilitychange', visivel); window.removeEventListener('focus', conferir) }
  }, [intervaloMs])
  return hoje
}
