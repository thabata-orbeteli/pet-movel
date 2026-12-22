import { useRef, useState } from 'react'
import { enviarEmail, guardarEnviado, salvarRascunho, type Composicao, type AnexoEnvio, type RespostaPronta } from '../dados/email'
import { arquivoParaBase64, LIMITE_ANEXOS, tamanhoArquivo } from '../lib/caixaEmail'
import { htmlParaTextoSimples, htmlVazio, limparHtml, textoParaHtml } from '../lib/editorEmail'
import { avisoSemCopia } from '../lib/email'
import Botao from './Botao'
import CampoEnderecos, { type SugestaoEndereco } from './CampoEnderecos'
import EditorTexto, { type ControleEditor } from './EditorTexto'

export type Rascunho = {
  para: string; cc: string; cco: string; assunto: string; texto: string; responde_a: string | null
  /** HTML (rascunho com formatação); sem ele o editor começa pelo texto */
  html?: string | null
  anexos: (AnexoEnvio & { tamanho: number })[]
  /** rascunho guardado que este substitui */
  rascunho_uid: number | null
  titulo: string
}

export const rascunhoVazio = (texto = ''): Rascunho =>
  ({ para: '', cc: '', cco: '', assunto: '', texto, responde_a: null, anexos: [], rascunho_uid: null, titulo: 'Novo e-mail' })

/** Escrever, responder, encaminhar ou continuar um rascunho: Para/Cc/Cco com sugestões, anexos, enviar ou salvar. */
export default function EscreverEmail({ inicial, sugestoes, respostas = [], aoTerminar, aoCancelar }: {
  inicial: Rascunho; sugestoes: SugestaoEndereco[]; respostas?: RespostaPronta[]
  aoTerminar: (aviso: string, rascunhoMudou: boolean) => void; aoCancelar: () => void
}) {
  const [r, setR] = useState<Rascunho>(inicial)
  const [copias, setCopias] = useState(!!(inicial.cc || inicial.cco))
  const [ocupado, setOcupado] = useState<'enviando' | 'salvando' | null>(null)
  const [erro, setErro] = useState<string | null>(null)
  /** U115: enviado, mas a cópia não ficou em Enviados. Guarda o que foi enviado para tentar de novo. */
  const [semCopia, setSemCopia] = useState<{ aviso: string; enviado: Composicao } | null>(null)
  const muda = (m: Partial<Rascunho>) => setR((x) => ({ ...x, ...m }))
  const [htmlInicial] = useState(() => (inicial.html ? limparHtml(inicial.html) : textoParaHtml(inicial.texto)))
  const [html, setHtml] = useState(htmlInicial)
  const editor = useRef<ControleEditor>(null)

  function usarResposta(id: string) {
    const rp = respostas.find((x) => x.id === id)
    if (rp) editor.current?.inserir(rp.texto)
  }

  async function anexar(arquivos: File[]) {
    if (!arquivos.length) return
    try {
      const novos = await Promise.all(arquivos.map(async (f) =>
        ({ nome: f.name, tipo: f.type || 'application/octet-stream', base64: await arquivoParaBase64(f), tamanho: f.size })))
      const todos = [...r.anexos, ...novos]
      if (todos.reduce((s, a) => s + a.tamanho, 0) > LIMITE_ANEXOS) { setErro('Anexos grandes demais: até 7 MB no total.'); return }
      muda({ anexos: todos })
      setErro(null)
    } catch (e) {
      setErro((e as Error).message)
    }
  }

  const corpo = () => ({
    para: r.para, cc: r.cc, cco: r.cco, assunto: r.assunto, texto: htmlParaTextoSimples(html), html, responde_a: r.responde_a, rascunho_uid: r.rascunho_uid,
    ...(r.anexos.length ? { anexos: r.anexos.map(({ tamanho: _t, ...a }) => a) } : {}),
  })

  async function enviar() {
    setOcupado('enviando')
    try {
      const enviado = corpo()
      const resp = await enviarEmail(enviado)
      if (resp.copia_enviados === false) { setSemCopia({ aviso: avisoSemCopia(resp.erro_copia), enviado }); return }
      aoTerminar(`Enviado para ${r.para.replace(/[,;\s]+$/, '')}.`, !!r.rascunho_uid)
    } catch (e) {
      setErro((e as Error).message)
    } finally {
      setOcupado(null)
    }
  }
  async function guardarDeNovo() {
    if (!semCopia) return
    setOcupado('enviando')
    setErro(null)
    try {
      await guardarEnviado({ ...semCopia.enviado, rascunho_uid: null })
      aoTerminar(`Enviado para ${r.para.replace(/[,;\s]+$/, '')}. Cópia guardada em Enviados.`, true)
    } catch (e) {
      setErro(`A cópia ainda não ficou em Enviados: ${(e as Error).message}`)
    } finally {
      setOcupado(null)
    }
  }
  async function salvar() {
    setOcupado('salvando')
    try {
      await salvarRascunho(corpo())
      aoTerminar('Rascunho salvo em Rascunhos.', true)
    } catch (e) {
      setErro((e as Error).message)
    } finally {
      setOcupado(null)
    }
  }

  return (
    <section aria-label="Escrever e-mail" className="print:hidden rounded-2xl border-2 border-amarelo bg-white p-4 flex flex-col gap-3">
      <h2 className="text-xl font-bold">{r.titulo}</h2>
      {erro && <p role="alert" className="text-erro font-semibold">{erro}</p>}
      <CampoEnderecos rotulo="Para" valor={r.para} onChange={(v) => muda({ para: v })} sugestoes={sugestoes} />
      {copias ? (<>
        <CampoEnderecos rotulo="Cc" valor={r.cc} onChange={(v) => muda({ cc: v })} sugestoes={sugestoes} />
        <CampoEnderecos rotulo="Cco (cópia oculta)" valor={r.cco} onChange={(v) => muda({ cco: v })} sugestoes={sugestoes} />
      </>) : (
        <button type="button" className="self-start underline min-h-11" onClick={() => setCopias(true)}>Adicionar Cc / Cco</button>
      )}
      <label className="flex flex-col gap-1 font-semibold">
        Assunto
        <input className="campo" value={r.assunto} onChange={(e) => muda({ assunto: e.target.value })} />
      </label>
      {respostas.length > 0 && (
        <label className="flex flex-col gap-1 font-semibold">
          Inserir resposta pronta
          <select className="campo" value="" onChange={(e) => usarResposta(e.target.value)}>
            <option value="">Escolha uma resposta pronta…</option>
            {respostas.map((x) => <option key={x.id} value={x.id}>{x.titulo}</option>)}
          </select>
        </label>
      )}
      <EditorTexto ref={editor} rotulo="Mensagem" inicial={htmlInicial} aoMudar={setHtml} />
      <label className="flex flex-col gap-1 font-semibold">
        Anexar arquivos (até 7 MB no total)
        <input type="file" multiple className="min-h-11"
          onChange={(e) => { const fs = [...(e.target.files ?? [])]; e.target.value = ''; void anexar(fs) }} />
      </label>
      {r.anexos.length > 0 && (
        <ul aria-label="Anexos do e-mail" className="flex flex-col gap-1">
          {r.anexos.map((a, i) => (
            <li key={`${a.nome}-${i}`} className="flex items-center justify-between gap-2">
              <span className="truncate">{a.nome} ({tamanhoArquivo(a.tamanho)})</span>
              <Botao variante="secundario" aria-label={`Tirar ${a.nome}`} onClick={() => muda({ anexos: r.anexos.filter((_, j) => j !== i) })}>Tirar</Botao>
            </li>
          ))}
        </ul>
      )}
      {semCopia ? (
        <div role="alert" className="rounded-xl border-2 border-amarelo bg-amarelo/10 p-3 flex flex-col gap-2">
          <p className="font-semibold">{semCopia.aviso}</p>
          <p className="text-sm">Não envie de novo: a pessoa já recebeu. Tente só guardar a cópia.</p>
          <div className="flex flex-wrap gap-2">
            <Botao className="flex-1" disabled={!!ocupado} onClick={() => void guardarDeNovo()}>
              {ocupado ? 'Guardando…' : 'Tentar guardar de novo'}
            </Botao>
            <Botao variante="voltar" disabled={!!ocupado} onClick={() => aoTerminar(semCopia.aviso, true)}>Fechar</Botao>
          </div>
        </div>
      ) : (
      <div className="flex flex-wrap gap-2">
        <Botao className="flex-1" disabled={!!ocupado || !r.para.trim() || !r.assunto.trim() || htmlVazio(html)} onClick={() => void enviar()}>
          {ocupado === 'enviando' ? 'Enviando…' : 'Enviar'}
        </Botao>
        <Botao variante="secundario" disabled={!!ocupado} onClick={() => void salvar()}>
          {ocupado === 'salvando' ? 'Salvando…' : 'Salvar rascunho'}
        </Botao>
        <Botao variante="voltar" onClick={aoCancelar}>Cancelar</Botao>
      </div>
      )}
    </section>
  )
}
