import { useEffect, useRef, useState } from 'react'
import { Icone } from './IconesEmail'

const BOTAO = 'min-h-11 px-4 inline-flex items-center justify-center rounded-lg font-bold'

/** Miniatura de uma foto escolhida (o endereço temporário sai quando a miniatura some). */
function Miniatura({ foto, rotulo }: { foto: Blob; rotulo: string }) {
  const [url, setUrl] = useState<string | null>(null)
  useEffect(() => {
    if (typeof URL.createObjectURL !== 'function') return
    const u = URL.createObjectURL(foto)
    setUrl(u)
    return () => URL.revokeObjectURL?.(u)
  }, [foto])
  return url
    ? <img src={url} alt={rotulo} className="h-20 w-20 object-cover rounded-lg border border-claro" />
    : <span className="h-20 w-20 inline-flex items-center justify-center rounded-lg border border-claro text-sm">{rotulo}</span>
}

/**
 * Fotos da observação (Thábata 19 e 23/12): até `max` fotos, uma por vez. Só a câmera (`capture`): sem ele, o Android 14
 * abre o seletor de fotos do sistema, que não tem câmera. Mostra as miniaturas com "Tirar".
 * A redução (~150 KB) e o envio ficam com quem usa (vão pela fila offline).
 */
export default function FotosRecado({ fotos, max, onChange }: {
  fotos: Blob[]
  max: number
  onChange: (fotos: Blob[]) => void
}) {
  const input = useRef<HTMLInputElement>(null)
  const cabe = Math.max(0, max - fotos.length)
  return (
    <div className="flex flex-col gap-2">
      <input ref={input} type="file" accept="image/*" capture="environment" className="hidden" aria-label="Foto da observação"
        onChange={(e) => {
          const novas = [...(e.target.files ?? [])].slice(0, cabe)
          if (novas.length) onChange([...fotos, ...novas])
          e.target.value = '' // a mesma foto pode ser escolhida de novo depois de tirar
        }} />
      {fotos.length > 0 && (
        <ul className="flex flex-wrap gap-3">
          {fotos.map((f, i) => (
            <li key={i} className="flex flex-col items-center gap-1">
              <Miniatura foto={f} rotulo={`Foto ${i + 1}`} />
              <button type="button" className={`${BOTAO} border border-claro text-sm`} aria-label={`Tirar foto ${i + 1}`}
                onClick={() => onChange(fotos.filter((_, j) => j !== i))}>Tirar</button>
            </li>
          ))}
        </ul>
      )}
      {cabe > 0 ? (
        <button type="button" className={`${BOTAO} self-start border border-claro bg-white`} onClick={() => input.current?.click()}>
          <Icone nome="camera" className="size-5 mr-2" />{fotos.length ? 'Tirar mais uma foto' : 'Tirar foto'}
        </button>
      ) : max > 0 && <p className="text-sm text-suave">Até {max === 3 ? '3 fotos' : `${max} foto${max > 1 ? 's' : ''} a mais`} por atendimento.</p>}
    </div>
  )
}
