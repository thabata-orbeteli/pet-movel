import { useState } from 'react'
import Botao from './Botao'
import { salvarContaBancaria, type ContaBancaria } from '../dados/extratoBanco'

type Form = { id: string | null; nome: string; banco: string; agencia: string; conta: string; ativa: boolean }
const vazio: Form = { id: null, nome: '', banco: '', agencia: '', conta: '', ativa: true }
const t = (x: string) => x.trim() || null

/** Contas bancárias da empresa (U32): o extrato sobe para uma conta; o giro soma o saldo de todas. */
export default function ContasBancarias({ contas, aoSalvar }: { contas: ContaBancaria[]; aoSalvar: () => void }) {
  const [form, setForm] = useState<Form | null>(null)
  const [erro, setErro] = useState<string | null>(null)
  const [salvando, setSalvando] = useState(false)

  const salvar = async () => {
    if (!form) return
    if (!form.nome.trim()) { setErro('Diga o nome curto da conta'); return }
    setSalvando(true)
    setErro(null)
    try {
      await salvarContaBancaria({ id: form.id, nome: form.nome.trim(), banco: t(form.banco), agencia: t(form.agencia), conta: t(form.conta), ativa: form.ativa })
      setForm(null)
      aoSalvar()
    } catch (e) {
      setErro((e as Error).message)
    } finally {
      setSalvando(false)
    }
  }

  const campo = (k: 'nome' | 'banco' | 'agencia' | 'conta', rotulo: string, max: number, largura = '') => form && (
    <label className="flex flex-col gap-1">
      <span className="font-semibold">{rotulo}</span>
      <input className={`campo ${largura}`} maxLength={max} value={form[k]} onChange={(e) => setForm({ ...form, [k]: e.target.value })} />
    </label>
  )

  return (
    <details className="rounded-xl border border-borda bg-white p-3">
      <summary className="font-titulo font-bold text-xl uppercase cursor-pointer min-h-11 flex items-center">Contas bancárias</summary>
      <ul className="flex flex-col divide-y">
        {contas.map((c) => (
          <li key={c.id} className="py-2 flex flex-wrap items-center gap-3">
            <span className="font-semibold">{c.nome}</span>
            <span className="text-sm">{[c.banco, c.agencia && `ag. ${c.agencia}`, c.conta && `conta ${c.conta}`].filter(Boolean).join(' · ')}</span>
            {!c.ativa && <span className="text-sm text-suave">desativada</span>}
            <Botao variante="secundario" onClick={() => {
              setErro(null)
              setForm({ id: c.id, nome: c.nome, banco: c.banco ?? '', agencia: c.agencia ?? '', conta: c.conta ?? '', ativa: c.ativa })
            }}>Editar</Botao>
          </li>
        ))}
      </ul>
      {!form && <div><Botao variante="secundario" onClick={() => { setErro(null); setForm(vazio) }}>Nova conta</Botao></div>}
      {form && (
        <div className="flex flex-wrap items-end gap-3" role="group" aria-label={form.id ? 'Editar conta' : 'Nova conta'}>
          {campo('nome', 'Nome curto', 60)}
          {campo('banco', 'Banco', 60)}
          {campo('agencia', 'Agência', 20, 'w-28')}
          {campo('conta', 'Conta', 30, 'w-40')}
          {form.id && (
            <label className="flex items-center gap-2 min-h-11">
              <input type="checkbox" checked={form.ativa} onChange={(e) => setForm({ ...form, ativa: e.target.checked })} />
              Ativa
            </label>
          )}
          <Botao onClick={() => void salvar()} disabled={salvando}>Salvar conta</Botao>
          <Botao variante="secundario" onClick={() => setForm(null)}>Cancelar</Botao>
        </div>
      )}
      {erro && <p role="alert" className="text-erro font-semibold">{erro}</p>}
    </details>
  )
}
