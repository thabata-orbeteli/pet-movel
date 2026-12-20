import { useState } from 'react'
import Botao from './Botao'
import { useCarregar } from './Carregavel'
import { contaDoCartao, listarContasBancarias } from '../dados/extratoBanco'
import { salvarCartao, type Cartao } from '../dados/faturaCartao'

type Form = { id: string | null; nome: string; final: string; dia: string; ativo: boolean }
const vazio: Form = { id: null, nome: '', final: '', dia: '15', ativo: true }

/** Cartões da empresa (Thábata 10/12): vários, cada um com o dia do vencimento; o Carlos muda quando quiser. */
export default function CartoesEmpresa({ cartoes, aoSalvar, novoNome, aoFechar }: {
  cartoes: Cartao[]; aoSalvar: () => void
  /** Tata 20/12: "+ Novo cartão" digitado na lista Cartão da importação abre o formulário com o nome */
  novoNome?: string | null
  aoFechar?: () => void
}) {
  const [form, setForm] = useState<Form | null>(novoNome != null ? { ...vazio, nome: novoNome } : null)
  const [erro, setErro] = useState<string | null>(null)
  const [salvando, setSalvando] = useState(false)
  // cada cartão pode ser ligado a uma conta bancária da empresa (U32)
  const contas = useCarregar(() => listarContasBancarias().catch(() => [])).dados ?? []

  const ligarConta = async (cartao: string, conta: string) => {
    setErro(null)
    try {
      await contaDoCartao(cartao, conta || null)
      aoSalvar()
    } catch (e) {
      setErro((e as Error).message)
    }
  }

  const salvar = async () => {
    if (!form) return
    const dia = Number(form.dia)
    if (!form.nome.trim()) { setErro('Diga o nome do cartão'); return }
    if (!Number.isInteger(dia) || dia < 1 || dia > 31) { setErro('Dia do vencimento: de 1 a 31'); return }
    setSalvando(true)
    setErro(null)
    try {
      await salvarCartao({ id: form.id, nome: form.nome.trim(), final: form.final.trim() || null, dia_vencimento: dia, ativo: form.ativo })
      setForm(null)
      aoSalvar()
      aoFechar?.()
    } catch (e) {
      setErro((e as Error).message)
    } finally {
      setSalvando(false)
    }
  }

  return (
    <section aria-labelledby="sec-cartoes" className="rounded-xl border border-borda bg-white p-3 flex flex-col gap-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="sec-cartoes" className="font-titulo font-bold text-xl uppercase">Cartões</h2>
        {!form && <Botao variante="secundario" onClick={() => { setErro(null); setForm(vazio) }}>+ Cartão</Botao>}
      </div>
      <p className="text-sm text-suave">
        Avisa para importar a fatura 7 dias antes do vencimento e para pagar 3 dias antes.
      </p>
      <ul className="flex flex-col divide-y">
        {cartoes.map((c) => (
          <li key={c.id} className="py-2 flex flex-wrap items-center gap-3">
            <span className="font-semibold">{c.nome}</span>
            {c.final && <span className="text-sm">final {c.final}</span>}
            <span className="text-sm">vence dia {c.dia_vencimento}</span>
            {!c.ativo && <span className="text-sm text-suave">desativado</span>}
            {contas.length > 0 && (
              <select className="campo" aria-label={`Conta do ${c.nome}`} value={c.conta_id ?? ''}
                onChange={(e) => void ligarConta(c.id, e.target.value)}>
                <option value="">Sem conta</option>
                {contas.map((k) => <option key={k.id} value={k.id}>{k.nome}</option>)}
              </select>
            )}
            <Botao variante="secundario" onClick={() => { setErro(null); setForm({ id: c.id, nome: c.nome, final: c.final ?? '', dia: String(c.dia_vencimento), ativo: c.ativo }) }}>
              Editar
            </Botao>
          </li>
        ))}
      </ul>
      {form && (
        <div className="flex flex-wrap items-end gap-3" role="group" aria-label={form.id ? 'Editar cartão' : 'Novo cartão'}>
          <label className="flex flex-col gap-1">
            <span className="font-semibold">Nome do cartão</span>
            <input className="campo" maxLength={60} value={form.nome} onChange={(e) => setForm({ ...form, nome: e.target.value })} />
          </label>
          <label className="flex flex-col gap-1">
            <span className="font-semibold">Final (opcional)</span>
            <input className="campo w-40" maxLength={30} value={form.final} onChange={(e) => setForm({ ...form, final: e.target.value })} />
          </label>
          <label className="flex flex-col gap-1">
            <span className="font-semibold">Dia do vencimento</span>
            <input className="campo w-24" inputMode="numeric" value={form.dia} onChange={(e) => setForm({ ...form, dia: e.target.value.replace(/\D/g, '').slice(0, 2) })} />
          </label>
          {form.id && (
            <label className="flex items-center gap-2 min-h-11">
              <input type="checkbox" checked={form.ativo} onChange={(e) => setForm({ ...form, ativo: e.target.checked })} />
              Ativo
            </label>
          )}
          <Botao onClick={() => void salvar()} disabled={salvando}>Salvar cartão</Botao>
          <Botao variante="secundario" onClick={() => { setForm(null); aoFechar?.() }}>Cancelar</Botao>
        </div>
      )}
      {erro && <p role="alert" className="text-erro font-semibold">{erro}</p>}
    </section>
  )
}
