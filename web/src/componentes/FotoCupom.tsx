import { useEffect, useRef, useState, type RefObject } from 'react'
import { Icone } from './IconesEmail'

const BOTAO = 'min-h-11 px-4 inline-flex items-center justify-center rounded-lg font-bold'

/**
 * Botão grande para tirar a foto do cupom (U45): o input de arquivo fica escondido e abre a câmera traseira.
 * Com foto escolhida, mostra a miniatura e "Trocar foto". `refInput` deixa a tela abrir a câmera de fora
 * (ex.: "Tirar foto" na pergunta de guardar sem foto). Usado também em "Anexar cupom" (U46).
 */
export default function FotoCupom({ foto, onChange, refInput }: {
  foto: Blob | null
  onChange: (foto: Blob | null) => void
  refInput?: RefObject<HTMLInputElement | null>
}) {
  const [url, setUrl] = useState<string | null>(null)
  useEffect(() => {
    if (!foto || typeof URL.createObjectURL !== 'function') { setUrl(null); return }
    const u = URL.createObjectURL(foto)
    setUrl(u)
    return () => URL.revokeObjectURL?.(u)
  }, [foto])

  const interno = useRef<HTMLInputElement>(null)
  const ref = refInput ?? interno
  const abrir = () => ref.current?.click()
  return (
    <div className="flex flex-col gap-2">
      <input ref={ref} type="file" accept="image/*" capture="environment" className="hidden"
        aria-label="Foto do cupom" onChange={(e) => { const f = e.target.files?.[0]; if (f) onChange(f) }} />
      {foto ? (
        <div className="flex items-center gap-3">
          {url
            ? <img src={url} alt="Foto do cupom escolhida" className="h-20 w-20 object-cover rounded-lg border border-claro" />
            : <span className="font-semibold">Foto do cupom escolhida</span>}
          <button type="button" className={`${BOTAO} border border-claro`} onClick={abrir}>Trocar foto</button>
        </div>
      ) : (
        <button type="button" className={`${BOTAO} min-h-16 w-full text-lg bg-white border border-claro`} onClick={abrir}>
          <Icone nome="camera" className="size-5 mr-2" />Tirar foto do cupom
        </button>
      )}
    </div>
  )
}
