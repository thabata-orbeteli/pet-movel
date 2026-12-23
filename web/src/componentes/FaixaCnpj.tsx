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

/** U109/U118: faixa clara "Nota fiscal no CNPJ …", para bater o olho antes de pedir a nota. Sem "Copiar" (Thábata 23/12). */
export default function FaixaCnpj({ dados }: { dados: CnpjNota | null }) {
  if (!dados) return null
  const cnpj = formatarCnpj(dados.cnpj.replace(/\D/g, '')) || dados.cnpj
  return (
    <p aria-label="CNPJ para a nota" className="rounded-lg bg-aviso px-3 py-2 text-sm">
      Nota fiscal no CNPJ <strong className="whitespace-nowrap text-lg">{cnpj}</strong>
    </p>
  )
}
