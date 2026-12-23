import { useEffect, useState } from 'react'
import { carregarCnpjNota, type CnpjNota } from '../dados/cnpjNota'
import { formatarCnpj } from '../lib/relatorios'

/** U109: carrega uma vez o CNPJ da empresa (ou o guardado no celular). */
export function useCnpjNota(): CnpjNota | null {
  const [v, setV] = useState<CnpjNota | null>(null)
  useEffect(() => {
    let vivo = true
    carregarCnpjNota().then((x) => { if (vivo) setV(x) }, () => {})
    return () => { vivo = false }
  }, [])
  return v
}

/** U109/U118 (Thábata 23/12): faixa clara "Nota fiscal no CNPJ …" com Copiar, para bater o olho antes de pedir a nota. */
export default function FaixaCnpj({ dados }: { dados: CnpjNota | null }) {
  const [copiado, setCopiado] = useState(false)
  if (!dados) return null
  const cnpj = formatarCnpj(dados.cnpj.replace(/\D/g, '')) || dados.cnpj
  const copiar = async () => {
    try {
      await navigator.clipboard.writeText(cnpj)
      setCopiado(true)
      window.setTimeout(() => setCopiado(false), 2000)
    } catch {
      setCopiado(false)
    }
  }
  return (
    <p aria-label="CNPJ para a nota" className="rounded-lg bg-aviso px-3 py-1 flex flex-wrap items-center justify-between gap-2 text-sm">
      <span>Nota fiscal no CNPJ <strong className="whitespace-nowrap text-lg">{cnpj}</strong></span>
      <button type="button" className="min-h-11 px-3 rounded-lg border border-claro bg-white font-semibold" onClick={() => void copiar()}>
        {copiado ? 'Copiado' : 'Copiar'}
      </button>
    </p>
  )
}
