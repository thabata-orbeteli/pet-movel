import { useState, type FormEvent } from 'react'
import { apagarContatoEmail, salvarContatoEmail, type ContatoEmail } from '../dados/email'
import { emailValido } from '../lib/email'
import Botao from './Botao'
import ListaBusca from './ListaBusca'

type Form = { id?: string; nome: string; email: string; grupo: string | null }

/**
 * Agenda de contatos de e-mail (quem não é cliente nem prestador: contabilidade, fornecedores…). O grupo junta
 * vários e-mails (ex.: Contabilidade) e vira uma sugestão só no "Para".
 */
export default function ContatosEmail({ contatos, inicial, aoMudar, aoFechar }: {
  contatos: ContatoEmail[]; inicial?: Form | null; aoMudar: () => Promise<void>; aoFechar: () => void
}) {
  const [form, setForm] = useState<Form | null>(inicial ?? null)
  const [erro, setErro] = useState<string | null>(null)
  const [ocupado, setOcupado] = useState(false)
  const [apagando, setApagando] = useState<string | null>(null)
  const grupos = [...new Set(contatos.map((c) => c.grupo).filter((g): g is string => !!g))].sort((a, b) => a.localeCompare(b, 'pt-BR'))
  const [extraGrupo, setExtraGrupo] = useState<string | null>(null)
  const opcoesGrupo = [...grupos, ...(extraGrupo && !grupos.includes(extraGrupo) ? [extraGrupo] : [])].map((g) => ({ valor: g, rotulo: g }))

  async function salvar(e: FormEvent) {
    e.preventDefault()
    if (!form) return
    if (!form.nome.trim()) { setErro('Informe o nome.'); return }
    if (!emailValido(form.email.trim().toLowerCase())) { setErro('E-mail inválido.'); return }
    setOcupado(true)
    try {
      await salvarContatoEmail(form)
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
      await apagarContatoEmail(id)
      await aoMudar()
    } catch (x) {
      setErro((x as Error).message)
    } finally {
      setOcupado(false)
      setApagando(null)
    }
  }

  const porGrupo = new Map<string, ContatoEmail[]>()
  for (const c of contatos) porGrupo.set(c.grupo ?? 'Sem grupo', [...(porGrupo.get(c.grupo ?? 'Sem grupo') ?? []), c])

  return (
    <section aria-label="Contatos de e-mail" className="rounded-2xl border border-borda bg-white p-4 flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-xl font-bold">Contatos de e-mail</h2>
        <div className="flex gap-2">
          {!form && <Botao onClick={() => setForm({ nome: '', email: '', grupo: null })}>Novo contato</Botao>}
          <Botao variante="secundario" onClick={aoFechar}>Fechar</Botao>
        </div>
      </div>
      <p className="text-sm text-suave">
        Para quem não é cliente nem prestador. Contatos do mesmo grupo (ex.: Contabilidade) aparecem juntos no "Para":
        escolher o grupo põe todos os e-mails dele.
      </p>
      {erro && <p role="alert" className="text-erro font-semibold">{erro}</p>}
      {form && (
        <form onSubmit={salvar} aria-label={form.id ? 'Editar contato' : 'Novo contato'} className="rounded-xl border border-borda p-3 grid sm:grid-cols-3 gap-3 items-end">
          <label className="flex flex-col gap-1 font-semibold">
            Nome
            <input className="campo" maxLength={120} value={form.nome} onChange={(e) => setForm({ ...form, nome: e.target.value })} />
          </label>
          <label className="flex flex-col gap-1 font-semibold">
            E-mail
            <input className="campo" type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
          </label>
          <ListaBusca rotulo="Grupo (opcional)" opcoes={opcoesGrupo} valor={form.grupo}
            onChange={(v) => setForm({ ...form, grupo: v })}
            onCriar={(t) => { setExtraGrupo(t.trim()); setForm({ ...form, grupo: t.trim() }) }}
            placeholder="Contabilidade, Fornecedores…" />
          <div className="flex gap-2 sm:col-span-3">
            <Botao type="submit" disabled={ocupado}>Salvar contato</Botao>
            <Botao variante="secundario" onClick={() => { setForm(null); setErro(null) }}>Cancelar</Botao>
          </div>
        </form>
      )}
      {contatos.length === 0 && !form && <p className="text-suave">Nenhum contato ainda.</p>}
      {[...porGrupo].map(([g, cs]) => (
        <div key={g} className="flex flex-col gap-1">
          <h3 className="font-bold">{g}</h3>
          <ul className="flex flex-col">
            {cs.map((c) => (
              <li key={c.id} className="flex flex-wrap items-center justify-between gap-2 border-b border-borda last:border-0 py-1">
                <span><span className="font-semibold">{c.nome}</span> <span className="text-suave">{c.email}</span></span>
                <span className="flex gap-2">
                  <Botao variante="secundario" aria-label={`Editar ${c.nome}`} onClick={() => setForm({ ...c })}>Editar</Botao>
                  <Botao variante="secundario" aria-label={`Apagar ${c.nome}`} disabled={ocupado} onClick={() => void apagar(c.id)}>
                    {apagando === c.id ? 'Confirmar' : 'Apagar'}
                  </Botao>
                </span>
              </li>
            ))}
          </ul>
        </div>
      ))}
    </section>
  )
}
