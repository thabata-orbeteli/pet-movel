import { useState, type FormEvent } from 'react'
import { apagarRespostaPronta, salvarRespostaPronta, type RespostaPronta } from '../dados/email'
import Botao from './Botao'

type Form = { id?: string; titulo: string; texto: string }

/** Cadastro das respostas prontas do e-mail (textos que se repetem). */
export default function RespostasProntas({ respostas, inicial, aoMudar, aoFechar }: {
  respostas: RespostaPronta[]; inicial?: Form | null; aoMudar: () => Promise<void>; aoFechar: () => void
}) {
  const [form, setForm] = useState<Form | null>(inicial ?? null)
  const [erro, setErro] = useState<string | null>(null)
  const [ocupado, setOcupado] = useState(false)
  const [apagando, setApagando] = useState<string | null>(null)

  async function salvar(e: FormEvent) {
    e.preventDefault()
    if (!form) return
    if (!form.titulo.trim() || !form.texto.trim()) { setErro('Preencha o título e o texto.'); return }
    setOcupado(true)
    try {
      await salvarRespostaPronta(form)
      setForm(null)
      setErro(null)
      await aoMudar()
    } catch (x) {
      setErro((x as Error).message)
    } finally {
      setOcupado(false)
    }
  }

  async function apagar(id: string) {
    if (apagando !== id) { setApagando(id); return }
    setOcupado(true)
    try {
      await apagarRespostaPronta(id)
      await aoMudar()
    } catch (x) {
      setErro((x as Error).message)
    } finally {
      setOcupado(false)
      setApagando(null)
    }
  }

  return (
    <section aria-label="Respostas prontas" className="print:hidden rounded-2xl border border-borda bg-white p-4 flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-xl font-bold">Respostas prontas</h2>
        <div className="flex gap-2">
          {!form && <Botao variante="secundario" onClick={() => setForm({ titulo: '', texto: '' })}>+ Resposta pronta</Botao>}
          <Botao variante="secundario" onClick={aoFechar}>Fechar</Botao>
        </div>
      </div>
      <p className="text-sm text-suave">Textos que se repetem. Ao escrever um e-mail, "Inserir resposta pronta" põe o texto na mensagem.</p>
      {erro && <p role="alert" className="text-erro font-semibold">{erro}</p>}
      {form && (
        <form onSubmit={salvar} aria-label={form.id ? 'Editar resposta pronta' : 'Nova resposta pronta'} className="rounded-xl border border-borda p-3 flex flex-col gap-3">
          <label className="flex flex-col gap-1 font-semibold">
            Título
            <input className="campo" maxLength={80} value={form.titulo} onChange={(e) => setForm({ ...form, titulo: e.target.value })}
              placeholder="Segue a fatura, Horários disponíveis…" />
          </label>
          <label className="flex flex-col gap-1 font-semibold">
            Texto
            <textarea className="campo min-h-40 font-texto" value={form.texto} onChange={(e) => setForm({ ...form, texto: e.target.value })} />
          </label>
          <div className="flex gap-2">
            <Botao type="submit" disabled={ocupado}>Salvar resposta pronta</Botao>
            <Botao variante="secundario" onClick={() => { setForm(null); setErro(null) }}>Cancelar</Botao>
          </div>
        </form>
      )}
      {respostas.length === 0 && !form && <p className="text-suave">Nenhuma resposta pronta ainda.</p>}
      <ul className="flex flex-col">
        {respostas.map((r) => (
          <li key={r.id} className="flex flex-wrap items-start justify-between gap-2 border-b border-borda last:border-0 py-2">
            <span className="min-w-0 flex-1">
              <span className="font-semibold block">{r.titulo}</span>
              <span className="text-sm text-suave line-clamp-2 whitespace-pre-wrap">{r.texto}</span>
            </span>
            <span className="flex gap-2">
              <Botao variante="discreto" className="min-w-24" aria-label={`Editar ${r.titulo}`} onClick={() => setForm({ ...r })}>Editar</Botao>
              <Botao variante={apagando === r.id ? 'perigo' : 'discreto'} className="min-w-24" aria-label={`Apagar ${r.titulo}`} disabled={ocupado} onClick={() => void apagar(r.id)}>
                Apagar
              </Botao>
            </span>
          </li>
        ))}
      </ul>
    </section>
  )
}
