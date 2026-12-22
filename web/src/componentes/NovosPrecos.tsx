import { useMemo, useState, type FormEvent } from 'react'
import { criarReajuste, type PrecoProprio } from '../dados/precos'
import { formatarReais, normalizar } from '../lib/formatos'
import { formatarData, valorProprioNaData } from '../lib/precos'
import Botao from './Botao'

type Props = {
  proprios: PrecoProprio[]
  /** true quando já existe tabela: a data precisa ser no futuro (a primeira tabela pode começar hoje) */
  temTabela: boolean
  hoje: string
  onCriada: (id: string, msg: string) => void
  onCancelar: () => void
}

/** Dia anterior (AAAA-MM-DD), para ler o valor que vale até a data nova. */
function diaAnterior(iso: string): string {
  const d = new Date(`${iso}T12:00:00`)
  d.setDate(d.getDate() - 1)
  return d.toLocaleDateString('sv-SE')
}

/** Como o banco calcula (criar_reajuste): valor que vale antes da data × fator, 2 casas; o que já está anotado para a data fica. */
export function linhaNovoPreco(p: PrecoProprio, inicio: string, fator: number): { atual: number; novo: number; sobe: boolean } {
  const atual = valorProprioNaData(p, diaAnterior(inicio))
  const anotado = (p.vigencias ?? []).find((v) => v.vigencia_inicio === inicio)
  if (anotado) return { atual, novo: Number(anotado.valor), sobe: false }
  if (p.desde && p.desde >= inicio) return { atual, novo: atual, sobe: false }
  return { atual, novo: Math.round(atual * fator * 100) / 100, sobe: true }
}

/**
 * U96 (Tata 22/12, prévia aprovada): "+ Tabela" e os dois reajustes viraram um botão só. Data + percentual ou digitar
 * os valores; com percentual, a lista dos pets com preço do pet, todos marcados (o Carlos desmarca quem não sobe).
 */
export default function NovosPrecos({ proprios, temTabela, hoje, onCriada, onCancelar }: Props) {
  const [inicio, setInicio] = useState('')
  const [como, setComo] = useState<'percentual' | 'digitar'>('percentual')
  const [percentual, setPercentual] = useState('')
  const [fora, setFora] = useState<Set<string>>(new Set())
  const [busca, setBusca] = useState('')
  const [msg, setMsg] = useState<string | null>(null)
  const [ocupado, setOcupado] = useState(false)

  const pct = Number(percentual.replace(',', '.') || '0')
  const fator = 1 + (Number.isNaN(pct) ? 0 : pct) / 100
  const ordenados = useMemo(() => [...proprios].sort((a, b) =>
    a.cliente.nome.localeCompare(b.cliente.nome, 'pt-BR') || (a.pet?.nome ?? '').localeCompare(b.pet?.nome ?? '', 'pt-BR')
    || a.servico.nome.localeCompare(b.servico.nome, 'pt-BR')), [proprios])
  const visiveis = ordenados.filter((p) => normalizar(`${p.pet?.nome ?? ''} ${p.cliente.nome} ${p.servico.nome}`).includes(normalizar(busca)))
  const marcados = ordenados.filter((p) => !fora.has(p.id)).map((p) => p.id)

  function alternar(id: string) {
    const n = new Set(fora)
    if (n.has(id)) n.delete(id)
    else n.add(id)
    setFora(n)
  }

  async function enviar(e: FormEvent) {
    e.preventDefault()
    if (!inicio) return setMsg('Escolha o dia em que os novos preços começam a valer.')
    if (temTabela && inicio <= hoje) return setMsg('A data precisa ser no futuro.')
    if (como === 'percentual' && (!percentual.trim() || Number.isNaN(pct) || fator <= 0)) return setMsg('Informe o percentual.')
    setOcupado(true)
    try {
      const nome = `Tabela ${formatarData(inicio)}`
      if (como === 'digitar') {
        const id = await criarReajuste(nome, inicio, 0, [])
        onCriada(id, `Tabela nova a partir de ${formatarData(inicio)}, com os valores de hoje: digite os novos valores na grade abaixo. Até essa data, vale a tabela atual.`)
      } else {
        const id = await criarReajuste(nome, inicio, pct, marcados)
        const pets = marcados.length ? ` e ${marcados.length} ${marcados.length === 1 ? 'preço do pet' : 'preços dos pets'}` : ''
        onCriada(id, `Tabela nova a partir de ${formatarData(inicio)}: ${String(pct).replace('.', ',')}% na tabela${pets}. Confira os valores na grade abaixo.`)
      }
    } catch (x) {
      setMsg((x as Error).message)
    } finally {
      setOcupado(false)
    }
  }

  return (
    <form onSubmit={enviar} aria-label="Novos preços" className="rounded-xl border-2 border-amarelo p-3 flex flex-col gap-3">
      <div className="grid sm:grid-cols-3 gap-3 items-end">
        <label className="flex flex-col gap-1 font-semibold">
          A partir de
          <input type="date" className="campo" value={inicio} onChange={(e) => setInicio(e.target.value)} />
        </label>
        <fieldset className="flex flex-col gap-1">
          <legend className="font-semibold">Como</legend>
          <label className="min-h-11 flex items-center gap-2">
            <input type="radio" name="como" className="w-5 h-5" checked={como === 'percentual'} onChange={() => setComo('percentual')} />
            Aplicar um percentual
          </label>
          <label className="min-h-11 flex items-center gap-2">
            <input type="radio" name="como" className="w-5 h-5" checked={como === 'digitar'} onChange={() => setComo('digitar')} />
            Digitar os valores
          </label>
        </fieldset>
        {como === 'percentual' && (
          <label className="flex flex-col gap-1 font-semibold">
            Percentual
            <input className="campo text-right" inputMode="decimal" placeholder="0" value={percentual} onChange={(e) => setPercentual(e.target.value)} />
          </label>
        )}
      </div>

      {como === 'digitar' && (
        <p className="text-sm text-suave">
          Cria a tabela nova com os valores de hoje para você trocar na grade. Até a data, vale a tabela atual. Os preços dos pets não mudam.
        </p>
      )}

      {como === 'percentual' && ordenados.length > 0 && (
        <fieldset className="flex flex-col gap-1">
          <legend className="font-semibold">Pets com preço do pet: sobem junto? ({marcados.length} de {ordenados.length} marcados)</legend>
          <p className="text-sm text-suave">Todos marcados. Desmarque quem não sobe.</p>
          <input className="campo" placeholder="Buscar pet ou cliente" aria-label="Buscar pet ou cliente" value={busca} onChange={(e) => setBusca(e.target.value)} />
          <ul className="max-h-72 overflow-y-auto divide-y divide-borda text-sm" aria-label="Preços dos pets">
            {visiveis.map((p) => {
              const l = inicio ? linhaNovoPreco(p, inicio, fator) : null
              const marcado = !fora.has(p.id)
              return (
                <li key={p.id}>
                  <label className="min-h-11 flex items-center gap-2">
                    <input type="checkbox" className="w-5 h-5" checked={marcado} onChange={() => alternar(p.id)} />
                    <span className="flex-1">{p.pet?.nome ?? 'Pet'} ({p.cliente.nome}) · {p.servico.nome}</span>
                    {l && (
                      <span className="whitespace-nowrap">
                        {marcado && l.sobe
                          ? <>{formatarReais(l.atual)} → <strong>{formatarReais(l.novo)}</strong></>
                          : <>fica {formatarReais(l.sobe ? l.atual : l.novo)}</>}
                      </span>
                    )}
                  </label>
                </li>
              )
            })}
          </ul>
        </fieldset>
      )}

      {msg && <p role="status" className="font-semibold">{msg}</p>}
      <div className="flex gap-2 justify-end">
        <Botao variante="secundario" onClick={onCancelar}>Cancelar</Botao>
        <Botao type="submit" disabled={ocupado}>Criar</Botao>
      </div>
    </form>
  )
}
