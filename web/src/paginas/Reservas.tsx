import AbasPrestadores from '../componentes/AbasPrestadores'
import { useState } from 'react'
import Botao from '../componentes/Botao'
import CampoDinheiro from '../componentes/CampoDinheiro'
import { useCarregar } from '../componentes/Carregavel'
import ListaBusca from '../componentes/ListaBusca'
import { carregarReservas, salvarReserva, usarReserva, type DadosReservas, type Reserva } from '../dados/reservas'
import { rotuloMes } from '../lib/fechamento'
import { formatarReais } from '../lib/formatos'
import { formatarData } from '../lib/precos'
import { hojeSP } from '../lib/van'

type LinhaDivisao = { van_id: string | null; percentual: string }
const lerPct = (t: string) => Number(t.replace(',', '.'))

function FormReserva({ dados, reserva, aoSalvar, aoCancelar }: {
  dados: DadosReservas; reserva: Reserva | null; aoSalvar: () => void; aoCancelar: () => void
}) {
  const hoje = hojeSP()
  const [prestador, setPrestador] = useState<string | null>(reserva?.prestador_id ?? null)
  const [inicial, setInicial] = useState<number | null>(reserva?.saldo_inicial ?? 0)
  const [mensal, setMensal] = useState<number | null>(reserva?.valor_mensal ?? null)
  const [mesInicio, setMesInicio] = useState((reserva?.mes_inicio ?? `${hoje.slice(0, 7)}-01`).slice(0, 7))
  const [ativa, setAtiva] = useState(reserva?.ativa ?? true)
  const [linhas, setLinhas] = useState<LinhaDivisao[]>(
    reserva?.divisao.length
      ? reserva.divisao.map((d) => ({ van_id: d.van_id, percentual: String(d.percentual).replace('.', ',') }))
      : [{ van_id: null, percentual: '100' }],
  )
  const [erro, setErro] = useState<string | null>(null)
  const [salvando, setSalvando] = useState(false)
  const soma = linhas.reduce((s, l) => s + (lerPct(l.percentual) || 0), 0)
  const usadas = new Set(linhas.map((l) => l.van_id))
  const ocupadas = new Set(dados.reservas.map((r) => r.prestador_id))
  const pessoas = dados.prestadores
    .filter((p) => (p.ativo || p.id === reserva?.prestador_id) && (p.id === reserva?.prestador_id || !ocupadas.has(p.id)))

  function mudar(i: number, parte: Partial<LinhaDivisao>) {
    setLinhas(linhas.map((l, j) => (j === i ? { ...l, ...parte } : l)))
  }

  async function salvar() {
    if (!prestador) { setErro('Escolha a pessoa.'); return }
    if (!mensal) { setErro('Digite o valor mensal.'); return }
    if (linhas.some((l) => !l.van_id || !(lerPct(l.percentual) > 0))) { setErro('Escolha a van e o percentual de cada linha.'); return }
    if (Math.abs(soma - 100) > 0.001) { setErro(`Os percentuais somam ${String(Math.round(soma * 100) / 100).replace('.', ',')}%, e precisam somar 100%.`); return }
    setErro(null)
    setSalvando(true)
    try {
      await salvarReserva({
        id: reserva?.id ?? null, prestador_id: prestador, saldo_inicial: inicial ?? 0, valor_mensal: mensal,
        mes_inicio: `${mesInicio}-01`, ativa,
        divisao: linhas.map((l) => ({ van_id: l.van_id!, percentual: lerPct(l.percentual) })),
      })
      aoSalvar()
    } catch (e) {
      setErro((e as Error).message)
      setSalvando(false)
    }
  }

  return (
    <fieldset className="bg-white rounded-2xl border border-borda p-4 flex flex-col gap-3">
      <legend className="font-bold px-1">{reserva ? `Mudar a reserva de ${reserva.prestador}` : 'Nova reserva'}</legend>
      {!reserva && (
        <ListaBusca rotulo="Pessoa" opcoes={pessoas.map((p) => ({ valor: p.id, rotulo: p.nome }))} valor={prestador} onChange={setPrestador} />
      )}
      <div className="grid sm:grid-cols-2 gap-3">
        <CampoDinheiro rotulo="Saldo já guardado" valor={inicial} onChange={setInicial} />
        <CampoDinheiro rotulo="Valor mensal" valor={mensal} onChange={setMensal} />
      </div>
      <label className="flex flex-col gap-1 font-semibold">
        Guardar a partir de
        <input type="month" className="campo" value={mesInicio} onChange={(e) => setMesInicio(e.target.value)} />
      </label>
      <div role="group" aria-label="Divisão entre as vans" className="flex flex-col gap-2">
        <p className="font-semibold">Divisão entre as vans</p>
        {linhas.map((l, i) => (
          <div key={i} className="flex flex-wrap items-end gap-2">
            <div className="flex-1 min-w-48">
              <ListaBusca rotulo={`Van ${i + 1}`}
                opcoes={dados.vans.filter((v) => v.id === l.van_id || !usadas.has(v.id)).map((v) => ({ valor: v.id, rotulo: v.nome }))}
                valor={l.van_id} onChange={(v) => mudar(i, { van_id: v })} />
            </div>
            <label className="flex flex-col gap-1 font-semibold w-28">
              Percentual {i + 1}
              <input className="campo" inputMode="decimal" value={l.percentual}
                onChange={(e) => mudar(i, { percentual: e.target.value })} />
            </label>
            {linhas.length > 1 && (
              <Botao variante="secundario" aria-label={`Tirar a van ${i + 1}`} onClick={() => setLinhas(linhas.filter((_, j) => j !== i))}>Tirar</Botao>
            )}
          </div>
        ))}
        <div className="flex flex-wrap items-center gap-3">
          {linhas.length < dados.vans.length && (
            <Botao variante="secundario" onClick={() => setLinhas([...linhas, { van_id: null, percentual: '' }])}>+ Outra van</Botao>
          )}
          <span className={Math.abs(soma - 100) > 0.001 ? 'text-erro' : 'text-suave'}>
            Soma: {String(Math.round(soma * 100) / 100).replace('.', ',')}%
          </span>
        </div>
      </div>
      <label className="flex items-center gap-2 min-h-11">
        <input type="checkbox" className="size-5" checked={ativa} onChange={(e) => setAtiva(e.target.checked)} />
        Reserva ativa (guarda o valor todo mês)
      </label>
      {erro && <p role="alert" className="text-erro">{erro}</p>}
      <div className="flex gap-2">
        <Botao onClick={salvar} disabled={salvando}>Salvar reserva</Botao>
        <Botao variante="voltar" onClick={aoCancelar}>Cancelar</Botao>
      </div>
    </fieldset>
  )
}

function FormUsar({ reserva, aoUsar, aoCancelar }: { reserva: Reserva; aoUsar: () => void; aoCancelar: () => void }) {
  const [valor, setValor] = useState<number | null>(null)
  const [data, setData] = useState(hojeSP())
  const [obs, setObs] = useState('')
  const [erro, setErro] = useState<string | null>(null)
  const [salvando, setSalvando] = useState(false)
  async function usar() {
    if (!valor) { setErro('Digite o valor.'); return }
    setErro(null)
    setSalvando(true)
    try {
      await usarReserva(reserva.id, valor, data, obs)
      aoUsar()
    } catch (e) {
      setErro((e as Error).message)
      setSalvando(false)
    }
  }
  return (
    <div role="group" aria-label={`Usar a reserva de ${reserva.prestador}`} className="flex flex-col gap-3 border-t border-borda pt-3">
      <div className="grid sm:grid-cols-2 gap-3">
        <CampoDinheiro rotulo="Valor a usar" valor={valor} onChange={setValor} />
        <label className="flex flex-col gap-1 font-semibold">
          Data
          <input type="date" className="campo" value={data} onChange={(e) => setData(e.target.value)} />
        </label>
      </div>
      <label className="flex flex-col gap-1 font-semibold">
        Observação
        <input className="campo" maxLength={300} value={obs} onChange={(e) => setObs(e.target.value)} />
      </label>
      {erro && <p role="alert" className="text-erro">{erro}</p>}
      <div className="flex gap-2">
        <Botao onClick={usar} disabled={salvando}>Confirmar uso</Botao>
        <Botao variante="voltar" onClick={aoCancelar}>Cancelar</Botao>
      </div>
    </div>
  )
}

export default function Reservas() {
  const mes = `${hojeSP().slice(0, 7)}-01`
  const { dados, erro, recarregar } = useCarregar(() => carregarReservas(mes))
  const [editando, setEditando] = useState<string | 'nova' | null>(null)
  const [usando, setUsando] = useState<string | null>(null)

  return (
    <main className="p-4 sm:p-6 flex flex-col gap-4 max-w-3xl w-full mx-auto">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="font-titulo font-bold text-3xl uppercase">Reservas de férias</h1>
        {dados && editando !== 'nova' && <Botao onClick={() => setEditando('nova')}>+ Nova reserva</Botao>}
      </div>
      <AbasPrestadores />
      {erro && <p role="alert" className="text-erro">{erro}</p>}
      {!dados && !erro && <p className="text-suave">Carregando…</p>}
      {dados && editando === 'nova' && (
        <FormReserva dados={dados} reserva={null} aoCancelar={() => setEditando(null)}
          aoSalvar={() => { setEditando(null); recarregar() }} />
      )}
      {dados && dados.reservas.length === 0 && editando !== 'nova' && <p className="text-suave">Nenhuma reserva criada ainda.</p>}
      {dados?.reservas.map((r) => {
        const nomeVan = (id: string) => dados.vans.find((v) => v.id === id)?.nome ?? 'Van'
        if (editando === r.id) {
          return <FormReserva key={r.id} dados={dados} reserva={r} aoCancelar={() => setEditando(null)}
            aoSalvar={() => { setEditando(null); recarregar() }} />
        }
        return (
          <section key={r.id} aria-label={`Reserva de ${r.prestador}`} className="bg-white rounded-2xl border border-borda p-4 flex flex-col gap-3">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h2 className="text-xl font-bold">
                  {r.prestador}{!r.ativa && <span className="ml-2 text-sm font-normal text-suave">(pausada)</span>}
                </h2>
                <p className="text-sm text-suave">
                  {formatarReais(r.valor_mensal)} por mês, desde {rotuloMes(r.mes_inicio.slice(0, 7) + '-01')}
                </p>
                <p className="text-sm text-suave">
                  {r.divisao.map((d) => `${nomeVan(d.van_id)} ${String(d.percentual).replace('.', ',')}%`).join(' · ')}
                </p>
              </div>
              <div className="text-right">
                <p className="text-sm text-suave">Total guardado</p>
                <p className="text-2xl font-bold" aria-label={`Saldo de ${r.prestador}`}>{formatarReais(r.saldo)}</p>
              </div>
            </div>
            <div className="flex flex-wrap gap-2">
              <Botao onClick={() => setUsando(usando === r.id ? null : r.id)}>Usar a reserva</Botao>
              <Botao variante="secundario" onClick={() => setEditando(r.id)}>Mudar a reserva</Botao>
            </div>
            {usando === r.id && (
              <FormUsar reserva={r} aoCancelar={() => setUsando(null)} aoUsar={() => { setUsando(null); recarregar() }} />
            )}
            <table className="w-full text-sm">
              <caption className="sr-only">Movimentos de {r.prestador}</caption>
              <thead>
                <tr className="text-left text-suave">
                  <th className="py-1 pr-3">Movimento</th><th className="py-1 pr-3">Mês</th><th className="py-1 pr-3">Data</th>
                  <th className="py-1 text-right">Valor</th><th className="py-1 pl-6 hidden sm:table-cell">Observação</th>
                </tr>
              </thead>
              <tbody>
                {r.movimentos.map((m) => (
                  <tr key={m.id} className="border-t border-borda align-top">
                    <td className="py-1 pr-3">
                      {m.tipo === 'guardado' ? 'Guardado' : 'Usado'}
                      {/* no celular a observação fica embaixo, para as colunas caberem separadas */}
                      {m.observacao && <span className="block sm:hidden text-xs text-suave break-words">{m.observacao}</span>}
                    </td>
                    <td className="py-1 pr-3">{rotuloMes(m.mes.slice(0, 7) + '-01')}</td>
                    <td className="py-1 pr-3 whitespace-nowrap">{formatarData(m.data)}</td>
                    <td className="py-1 text-right whitespace-nowrap">{m.tipo === 'usado' ? '−' : '+'} {formatarReais(m.valor)}</td>
                    <td className="py-1 pl-6 hidden sm:table-cell">{m.observacao ?? ''}</td>
                  </tr>
                ))}
                {r.saldo_inicial > 0 && (
                  <tr className="border-t border-borda text-suave">
                    <td className="py-1 pr-3" colSpan={3}>Saldo de antes</td>
                    <td className="py-1 text-right whitespace-nowrap">+ {formatarReais(r.saldo_inicial)}</td><td className="hidden sm:table-cell" />
                  </tr>
                )}
              </tbody>
            </table>
          </section>
        )
      })}
    </main>
  )
}
