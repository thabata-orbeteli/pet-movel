import { useCallback, useEffect, useState } from 'react'
import Botao from '../componentes/Botao'
import { enviarEmail, lerEmail, listarEmails, type EmailLido, type ResumoEmail } from '../dados/email'
import { quandoEmail, rascunhoResposta } from '../lib/caixaEmail'
import { emailValido } from '../lib/email'

type Rascunho = { para: string; assunto: string; texto: string; responde_a: string | null }

/**
 * E-mail da empresa (falecom, Locaweb) dentro do app, só admin: caixa de entrada, ler e responder.
 * Só texto (HTML vira texto; anexos aparecem pelo nome e se abrem no webmail).
 */
export default function Email() {
  const [lista, setLista] = useState<ResumoEmail[] | null>(null)
  const [mais, setMais] = useState(false)
  const [erro, setErro] = useState<string | null>(null)
  const [carregando, setCarregando] = useState(false)
  const [aberta, setAberta] = useState<EmailLido | null>(null)
  const [abrindo, setAbrindo] = useState<number | null>(null)
  const [rascunho, setRascunho] = useState<Rascunho | null>(null)
  const [enviando, setEnviando] = useState(false)
  const [aviso, setAviso] = useState<string | null>(null)

  const carregar = useCallback(async () => {
    setCarregando(true)
    try {
      const r = await listarEmails()
      setLista(r.mensagens)
      setMais(r.mais)
      setErro(null)
    } catch (e) {
      setErro((e as Error).message)
    } finally {
      setCarregando(false)
    }
  }, [])
  useEffect(() => { void carregar() }, [carregar])

  async function anteriores() {
    if (!lista?.length) return
    setCarregando(true)
    try {
      const r = await listarEmails(Math.min(...lista.map((m) => m.uid)))
      setLista([...lista, ...r.mensagens])
      setMais(r.mais)
    } catch (e) {
      setErro((e as Error).message)
    } finally {
      setCarregando(false)
    }
  }

  async function abrir(m: ResumoEmail) {
    setAbrindo(m.uid)
    setRascunho(null)
    setAviso(null)
    try {
      setAberta(await lerEmail(m.uid))
      setLista((l) => l?.map((x) => (x.uid === m.uid ? { ...x, lido: true } : x)) ?? l)
      setErro(null)
    } catch (e) {
      setErro((e as Error).message)
    } finally {
      setAbrindo(null)
    }
  }

  async function enviar() {
    if (!rascunho) return
    if (!emailValido(rascunho.para.trim())) { setErro('E-mail do destinatário inválido.'); return }
    setEnviando(true)
    try {
      await enviarEmail({ ...rascunho, para: rascunho.para.trim() })
      setAviso(`Enviado para ${rascunho.para.trim()}.`)
      setRascunho(null)
      setErro(null)
    } catch (e) {
      setErro((e as Error).message)
    } finally {
      setEnviando(false)
    }
  }

  return (
    <main className="p-4 flex flex-col gap-4 max-w-6xl w-full mx-auto">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="font-titulo font-bold text-3xl uppercase">E-mail</h1>
        <div className="flex gap-2">
          <Botao variante="secundario" disabled={carregando} onClick={() => void carregar()}>Atualizar</Botao>
          <Botao onClick={() => { setAberta(null); setAviso(null); setRascunho({ para: '', assunto: '', texto: '', responde_a: null }) }}>Escrever</Botao>
        </div>
      </div>
      {erro && <p role="alert" className="text-erro font-bold">{erro}</p>}
      {aviso && <p role="status" className="font-semibold">{aviso}</p>}

      <div className="grid lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)] gap-4 items-start">
        <section aria-label="Caixa de entrada" className="rounded-2xl border border-borda bg-white flex flex-col">
          {!lista && carregando && <p className="p-4 text-suave">Carregando…</p>}
          {lista && lista.length === 0 && <p className="p-4 text-suave">Caixa de entrada vazia.</p>}
          <ul>
            {lista?.map((m) => (
              <li key={m.uid} className="border-b border-borda last:border-0">
                <button type="button" onClick={() => void abrir(m)} disabled={abrindo !== null}
                  className={`w-full text-left p-3 min-h-11 flex flex-col gap-0.5 ${aberta?.uid === m.uid ? 'bg-amarelo/20' : ''}`}>
                  <span className="flex justify-between gap-2">
                    <span className={`truncate ${m.lido ? '' : 'font-bold'}`}>{m.de.nome || m.de.email}</span>
                    <span className="text-sm text-suave shrink-0">{abrindo === m.uid ? 'Abrindo…' : quandoEmail(m.data)}</span>
                  </span>
                  <span className={`truncate text-sm ${m.lido ? 'text-suave' : 'font-semibold'}`}>{m.assunto || '(sem assunto)'}</span>
                </button>
              </li>
            ))}
          </ul>
          {mais && <Botao variante="secundario" className="m-3" disabled={carregando} onClick={() => void anteriores()}>Ver mais antigas</Botao>}
        </section>

        <div className="flex flex-col gap-4">
          {aberta && !rascunho && (
            <article aria-label="Mensagem" className="rounded-2xl border border-borda bg-white p-4 flex flex-col gap-3">
              <div>
                <h2 className="text-xl font-bold">{aberta.assunto || '(sem assunto)'}</h2>
                <p className="text-sm text-suave">
                  De {aberta.de.nome ? `${aberta.de.nome} <${aberta.de.email}>` : aberta.de.email} · {quandoEmail(aberta.data)}
                </p>
              </div>
              <div className="whitespace-pre-wrap break-words font-texto">{aberta.texto || '(mensagem sem texto)'}</div>
              {aberta.anexos.length > 0 && (
                <p className="text-sm rounded-xl bg-aviso p-2">
                  Anexos (abra pelo webmail da Locaweb): {aberta.anexos.join(', ')}
                </p>
              )}
              <Botao onClick={() => setRascunho({ ...rascunhoResposta(aberta), responde_a: aberta.message_id })}>Responder</Botao>
            </article>
          )}

          {rascunho && (
            <section aria-label="Escrever e-mail" className="rounded-2xl border-2 border-amarelo bg-white p-4 flex flex-col gap-3">
              <h2 className="text-xl font-bold">{rascunho.responde_a ? 'Responder' : 'Novo e-mail'}</h2>
              <label className="flex flex-col gap-1 font-semibold">
                Para
                <input className="campo" type="email" value={rascunho.para} onChange={(e) => setRascunho({ ...rascunho, para: e.target.value })} />
              </label>
              <label className="flex flex-col gap-1 font-semibold">
                Assunto
                <input className="campo" value={rascunho.assunto} onChange={(e) => setRascunho({ ...rascunho, assunto: e.target.value })} />
              </label>
              <label className="flex flex-col gap-1 font-semibold">
                Mensagem
                <textarea className="campo min-h-72 font-texto" value={rascunho.texto} onChange={(e) => setRascunho({ ...rascunho, texto: e.target.value })} />
              </label>
              <div className="flex gap-2">
                <Botao className="flex-1" disabled={enviando || !rascunho.para.trim() || !rascunho.assunto.trim() || !rascunho.texto.trim()}
                  onClick={() => void enviar()}>{enviando ? 'Enviando…' : 'Enviar'}</Botao>
                <Botao variante="secundario" onClick={() => setRascunho(null)}>Cancelar</Botao>
              </div>
            </section>
          )}
        </div>
      </div>
    </main>
  )
}
