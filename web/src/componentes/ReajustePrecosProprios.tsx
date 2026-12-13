import { useMemo, useState, type FormEvent } from 'react'
import { reajustarPrecosProprios, type LinhaReajusteProprio, type PrecoProprio } from '../dados/precos'
import { formatarReais, normalizar } from '../lib/formatos'
import { formatarData } from '../lib/precos'
import Botao from './Botao'

type Props = { proprios: PrecoProprio[]; onFeito: () => void }

/**
 * U57: reajuste dos preços próprios. Percentual (mesmas regras do reajuste da tabela) e data de início; todos os
 * clientes com preço próprio marcados (o Carlos desmarca quem fica de fora); prévia calculada pelo banco
 * (mesmo arredondamento da gravação) antes de confirmar.
 */
export default function ReajustePrecosProprios({ proprios, onFeito }: Props) {
  const clientes = useMemo(() => {
    const m = new Map<string, string>()
    for (const p of proprios) m.set(p.cliente_id, p.cliente.nome)
    return [...m].map(([id, nome]) => ({ id, nome })).sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'))
  }, [proprios])
  const [form, setForm] = useState({ inicio: '', percentual: '' })
  const [fora, setFora] = useState<Set<string>>(new Set())
  const [busca, setBusca] = useState('')
  const [previa, setPrevia] = useState<LinhaReajusteProprio[] | null>(null)
  const [msg, setMsg] = useState<string | null>(null)
  const [ocupado, setOcupado] = useState(false)

  const marcados = clientes.filter((c) => !fora.has(c.id)).map((c) => c.id)
  const visiveis = clientes.filter((c) => normalizar(c.nome).includes(normalizar(busca)))

  function alternar(id: string) {
    const n = new Set(fora)
    if (n.has(id)) n.delete(id)
    else n.add(id)
    setFora(n)
    setPrevia(null)
  }

  async function rodar(confirmar: boolean) {
    const pct = Number(form.percentual.replace(',', '.') || '0')
    if (!form.inicio || Number.isNaN(pct)) return setMsg('Informe a data de início e o percentual.')
    if (!marcados.length) return setMsg('Marque ao menos um cliente.')
    setOcupado(true)
    try {
      const linhas = await reajustarPrecosProprios(form.inicio, pct, marcados, confirmar)
      if (confirmar) {
        setMsg(`${linhas.length} ${linhas.length === 1 ? 'preço reajustado' : 'preços reajustados'} a partir de ${formatarData(form.inicio)}.`)
        setPrevia(null)
        setForm({ inicio: '', percentual: '' })
        onFeito()
      } else {
        setMsg(null)
        setPrevia(linhas)
      }
    } catch (x) {
      setMsg((x as Error).message)
    } finally {
      setOcupado(false)
    }
  }

  function enviar(e: FormEvent) {
    e.preventDefault()
    void rodar(false)
  }

  if (!clientes.length) return null
  return (
    <div className="flex flex-col gap-3 border-t border-borda pt-3">
      <h3 className="font-semibold text-lg">Reajustar preços próprios</h3>
      <p className="text-sm text-suave">
        Atendimentos a partir da data usam o valor novo; os de antes continuam com o atual (finalizados nunca mudam).
      </p>
      <form onSubmit={enviar} className="grid sm:grid-cols-3 gap-3 items-end" aria-label="Reajustar preços próprios">
        <label className="flex flex-col gap-1 font-semibold">
          A partir de
          <input type="date" className="campo" value={form.inicio}
            onChange={(e) => { setForm({ ...form, inicio: e.target.value }); setPrevia(null) }} />
        </label>
        <label className="flex flex-col gap-1 font-semibold">
          Percentual dos preços próprios
          <input className="campo text-right" inputMode="decimal" placeholder="0" value={form.percentual}
            onChange={(e) => { setForm({ ...form, percentual: e.target.value }); setPrevia(null) }} />
        </label>
        <Botao type="submit" variante="secundario" disabled={ocupado}>Ver prévia</Botao>
      </form>
      <fieldset className="flex flex-col gap-1">
        <legend className="font-semibold">Clientes ({marcados.length} de {clientes.length} marcados)</legend>
        <input className="campo" placeholder="Buscar cliente" aria-label="Buscar cliente" value={busca}
          onChange={(e) => setBusca(e.target.value)} />
        <ul className="max-h-64 overflow-y-auto">
          {visiveis.map((c) => (
            <li key={c.id}>
              <label className="min-h-11 flex items-center gap-2">
                <input type="checkbox" className="w-5 h-5" checked={!fora.has(c.id)} onChange={() => alternar(c.id)} />
                {c.nome}
              </label>
            </li>
          ))}
        </ul>
      </fieldset>
      {previa && (
        <div className="flex flex-col gap-2">
          <ul className="text-sm divide-y divide-borda" aria-label="Prévia do reajuste">
            {previa.map((l) => (
              <li key={l.preco_id} className="min-h-11 flex items-center justify-between gap-2">
                <span>{l.cliente} · {l.pet ?? 'todos os pets'} · {l.servico}</span>
                <span className="whitespace-nowrap">{formatarReais(Number(l.atual))} → <strong>{formatarReais(Number(l.novo))}</strong></span>
              </li>
            ))}
          </ul>
          <Botao className="justify-self-end self-end" disabled={ocupado} onClick={() => void rodar(true)}>Confirmar reajuste</Botao>
        </div>
      )}
      {msg && <p role="status" className="font-semibold">{msg}</p>}
    </div>
  )
}
