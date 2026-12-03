import { useCallback, useEffect, useState } from 'react'

/** Carrega dados assíncronos com estado de carregando/erro e função para recarregar. */
export function useCarregar<T>(carregar: () => Promise<T>, chave?: unknown) {
  const [dados, setDados] = useState<T | null>(null)
  const [erro, setErro] = useState<string | null>(null)
  const [versao, setVersao] = useState(0)
  const recarregar = useCallback(() => setVersao((v) => v + 1), [])

  useEffect(() => {
    let vivo = true
    carregar().then(
      (d) => vivo && (setDados(d), setErro(null)),
      (e: Error) => vivo && setErro(e.message),
    )
    return () => {
      vivo = false
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [versao, chave])

  return { dados, erro, recarregar, carregando: dados === null && erro === null }
}
