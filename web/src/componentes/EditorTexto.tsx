import { useEffect, useId, useImperativeHandle, useRef, type Ref } from 'react'
import { textoParaHtml } from '../lib/editorEmail'

export type ControleEditor = { inserir: (texto: string) => void }

const CORES = [
  { nome: 'preto', valor: '#1f2937' }, { nome: 'vermelho', valor: '#dc2626' }, { nome: 'azul', valor: '#2563eb' },
  { nome: 'verde', valor: '#16a34a' }, { nome: 'laranja', valor: '#ea580c' },
]

/**
 * Caixa de texto com formatação (como no Outlook): negrito, itálico, sublinhado, listas e cor.
 * Guarda HTML. Usa o editor do próprio navegador (contentEditable + execCommand), sem biblioteca.
 */
export default function EditorTexto({ rotulo, inicial, aoMudar, ref }: {
  rotulo: string; inicial: string; aoMudar: (html: string) => void; ref?: Ref<ControleEditor>
}) {
  const caixa = useRef<HTMLDivElement>(null)
  const idRotulo = useId()
  const selecao = useRef<Range | null>(null)

  // conteúdo inicial só uma vez: depois o navegador cuida (controlar a cada tecla faria o cursor pular)
  useEffect(() => {
    if (caixa.current) caixa.current.innerHTML = inicial
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const guardarSelecao = () => {
    const s = document.getSelection()
    if (s && s.rangeCount && caixa.current?.contains(s.getRangeAt(0).commonAncestorContainer)) selecao.current = s.getRangeAt(0).cloneRange()
  }
  const avisar = () => { if (caixa.current) aoMudar(caixa.current.innerHTML) }

  function comando(nome: string, valor?: string) {
    caixa.current?.focus()
    const s = document.getSelection()
    if (selecao.current && s) { s.removeAllRanges(); s.addRange(selecao.current) }
    if (typeof document.execCommand === 'function') {
      if (nome === 'foreColor') document.execCommand('styleWithCSS', false, 'true')
      document.execCommand(nome, false, valor)
    }
    guardarSelecao()
    avisar()
  }

  useImperativeHandle(ref, () => ({
    /** onde está o cursor ou, sem cursor, no começo (antes da assinatura e do texto citado) */
    inserir(texto: string) {
      const el = caixa.current
      if (!el) return
      let r = selecao.current
      if (!r) { r = document.createRange(); r.setStart(el, 0); r.collapse(true) }
      r.deleteContents()
      const tmp = document.createElement('div')
      tmp.innerHTML = textoParaHtml(texto.trim())
      const nos = [...tmp.childNodes]
      const frag = document.createDocumentFragment()
      nos.forEach((n) => frag.appendChild(n))
      const ultimo = nos[nos.length - 1]
      r.insertNode(frag)
      if (ultimo) { r.setStartAfter(ultimo); r.collapse(true) }
      selecao.current = r.cloneRange()
      el.focus()
      const s = document.getSelection()
      if (s) { s.removeAllRanges(); s.addRange(r) }
      avisar()
    },
  }))

  const botao = 'min-h-11 min-w-11 px-2 rounded-lg border border-borda bg-white hover:bg-fundo'
  return (
    <div className="flex flex-col gap-1">
      <span id={idRotulo} className="font-semibold">{rotulo}</span>
      <div role="toolbar" aria-label="Formatação" className="flex flex-wrap gap-1"
        onMouseDown={(e) => { if ((e.target as HTMLElement).closest('button')) e.preventDefault() }}>
        <button type="button" className={`${botao} font-bold`} aria-label="Negrito" title="Negrito" onClick={() => comando('bold')}>N</button>
        <button type="button" className={`${botao} italic`} aria-label="Itálico" title="Itálico" onClick={() => comando('italic')}>I</button>
        <button type="button" className={`${botao} underline`} aria-label="Sublinhado" title="Sublinhado" onClick={() => comando('underline')}>S</button>
        <button type="button" className={botao} aria-label="Lista com marcadores" title="Lista com marcadores" onClick={() => comando('insertUnorderedList')}>• Lista</button>
        <button type="button" className={botao} aria-label="Lista numerada" title="Lista numerada" onClick={() => comando('insertOrderedList')}>1. Lista</button>
        {CORES.map((c) => (
          <button key={c.nome} type="button" className={botao} aria-label={`Cor ${c.nome}`} title={`Cor ${c.nome}`} onClick={() => comando('foreColor', c.valor)}>
            <span aria-hidden className="inline-block w-5 h-5 rounded-full align-middle" style={{ background: c.valor }} />
          </button>
        ))}
        <button type="button" className={botao} aria-label="Tirar formatação" title="Tirar formatação" onClick={() => comando('removeFormat')}>Limpar</button>
      </div>
      <div ref={caixa} role="textbox" aria-multiline="true" aria-labelledby={idRotulo} contentEditable suppressContentEditableWarning
        className="campo min-h-72 font-texto break-words overflow-auto [&_ul]:list-disc [&_ol]:list-decimal [&_ul]:pl-6 [&_ol]:pl-6"
        onInput={() => { guardarSelecao(); avisar() }} onKeyUp={guardarSelecao} onMouseUp={guardarSelecao} onBlur={guardarSelecao} />
    </div>
  )
}
