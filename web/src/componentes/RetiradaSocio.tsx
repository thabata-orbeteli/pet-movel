import { useState } from 'react'
import Botao from './Botao'
import BotaoRecibo from './BotaoRecibo'
import CampoDinheiro from './CampoDinheiro'
import { useCarregar } from './Carregavel'
import { apagarRetirada, carregarRetirada, carregarSaldoRetirada, lancarRetirada, lancarRetiradaExtrato } from '../dados/retirada'
import { formatarReais } from '../lib/formatos'
import { motivoSugestao, type SaldoSocio, type TipoRetirada } from '../lib/retirada'
import { hojeISO } from '../lib/pets'
import ComoCalcula from './ComoCalcula'

const reais = (v: number | null) => (v == null ? '—' : formatarReais(v))
const cor = (v: number | null) => (v == null || v === 0 ? '' : v > 0 ? 'text-verde' : 'text-erro')

/** Aba "Previsão" › Retirada do sócio e Capital Pet (U27). */
export default function RetiradaSocio({ mes }: { mes: string }) {
  const { dados, erro, recarregar } = useCarregar(() => carregarRetirada(mes), mes)
  const saldo = useCarregar(() => carregarSaldoRetirada(mes), mes)
  const r = dados?.mes === mes ? dados : null
  if (erro) return <p role="alert" className="text-erro font-semibold">{erro}</p>
  if (!r) return <p>Carregando…</p>
  const c = r.confirmada
  const saldos = saldo.dados?.mes === mes ? saldo.dados : null
  const mudou = () => { recarregar(); saldo.recarregar() }

  return (
    <section aria-labelledby="sec-retirada" className="bg-white rounded-2xl border border-borda p-4 flex flex-col gap-4">
      <h2 id="sec-retirada" className="font-titulo font-bold text-2xl uppercase">Retirada dos sócios e Capital Pet</h2>
      <dl className="grid gap-3 grid-cols-2 sm:grid-cols-4">
        {([
          ['Resultado do mês (vans somadas)', reais(r.resultado), cor(r.resultado)],
          ['Retirada sugerida (sócios somados)', reais(r.sugerida), ''],
          ['Retirado no mês (sócios somados)', c ? reais(c.valor) : 'nada lançado', ''],
          ['Capital Pet do mês', reais(r.capital_pet), cor(r.capital_pet)],
        ] as const).map(([t, v, k]) => (
          <div key={t} className="rounded-xl bg-fundo p-3">
            <dt className="text-sm text-suave">{t}</dt>
            <dd className={`text-xl font-bold ${k}`}>{v}</dd>
          </div>
        ))}
      </dl>
      <p className="text-sm text-suave">{motivoSugestao(r)}</p>

      {saldo.erro && <p role="alert" className="text-erro font-semibold">{saldo.erro}</p>}
      {saldos && saldos.socios.length > 0 && (
        <ul className="flex flex-col gap-3" aria-label="Retiradas de cada sócio">
          {saldos.socios.map((s) => (
            <CartaoSocio key={s.socio_id} mes={mes} s={s} terminou={saldos.mes_terminou}
              recibo={(r.socios.find((x) => x.socio_id === s.socio_id)?.confirmada?.distribuicao ?? 0) > 0} aoMudar={mudou} />
          ))}
        </ul>
      )}

      {c && (
        <>
          <dl className="grid gap-3 grid-cols-2 sm:grid-cols-4">
            {([
              ['Pró-labore', reais(c.pro_labore)],
              ['Distribuição de lucros', reais(c.distribuicao)],
              ['Capital Pet acumulado', reais(r.capital_acumulado)],
              ['Meses confirmados', String(r.meses_confirmados)],
            ] as const).map(([t, v]) => (
              <div key={t} className="rounded-xl bg-fundo p-3">
                <dt className="text-sm text-suave">{t}</dt>
                <dd className={`text-lg font-bold ${t === 'Capital Pet acumulado' ? cor(r.capital_acumulado) : ''}`}>{v}</dd>
              </div>
            ))}
          </dl>
          <div className="overflow-x-auto">
            <table className="w-full text-sm" aria-label="Retirada dividida pelas vans">
              <thead>
                <tr className="text-left border-b border-borda">
                  <th className="py-2 pr-3">Van</th>
                  <th className="py-2 pr-3 text-right">Resultado</th>
                  <th className="py-2 pr-3 text-right">Parte da retirada</th>
                  <th className="py-2 pr-3 text-right">Sobra</th>
                </tr>
              </thead>
              <tbody>
                {r.vans.map((v) => (
                  <tr key={v.van_id} className="border-b border-borda">
                    <th scope="row" className="py-2 pr-3 text-left font-normal">{v.nome}</th>
                    <td className="py-2 pr-3 text-right">{reais(v.resultado)}</td>
                    <td className="py-2 pr-3 text-right">{reais(v.retirada)}</td>
                    <td className={`py-2 pr-3 text-right font-semibold ${cor(v.sobra)}`}>{reais(v.sobra)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
      <p className="text-sm text-suave">Lance cada retirada no dia em que saiu da conta. Pró-labore = o valor que caiu na conta. Capital Pet = resultado − retirado.</p>
      <ComoCalcula>
        A retirada não é despesa da van: vem depois do resultado. Sugestão = a soma das retiradas padrão dos sócios, ou o
        resultado se for menor (zero se negativo), dividida pela retirada padrão de cada um. Cada retirada é lançada
        com a data, o tipo (pró-labore, pelo valor que caiu na conta, ou distribuição de lucros) e o valor; o retirado do
        mês é a soma. Direito do mês = a retirada padrão enquanto o mês corre; depois que o mês termina, a sugestão pelo
        resultado. Ainda pode retirar = saldo dos meses anteriores + direito − retirado: o que passou desconta do mês
        seguinte e o que sobrou fica para o sócio. Capital Pet = resultado − retirado; o acumulado soma os meses com
        retirada. Cada van paga uma parte da retirada proporcional ao resultado dela; van com resultado zero ou negativo não paga.
      </ComoCalcula>
    </section>
  )
}

const ROTULO_TIPO: Record<TipoRetirada, string> = { pro_labore: 'Pró-labore', distribuicao: 'Distribuição de lucros' }
const dataCurta = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`

/** Um sócio: saldo, retiradas lançadas no mês e "+ Retirada" (Tata 20/12). */
function CartaoSocio({ mes, s, terminou, recibo, aoMudar }: {
  mes: string; s: SaldoSocio; terminou: boolean; recibo: boolean; aoMudar: () => void
}) {
  const hoje = hojeISO()
  const dataPadrao = hoje.slice(0, 7) === mes.slice(0, 7) ? hoje : mes
  const [aberto, setAberto] = useState(false)
  const [data, setData] = useState(dataPadrao)
  const [tipo, setTipo] = useState<TipoRetirada>('distribuicao')
  const [valor, setValor] = useState<number | null>(null)
  const [obs, setObs] = useState('')
  const [apagando, setApagando] = useState<string | null>(null)
  const [tipoExtrato, setTipoExtrato] = useState<Record<string, TipoRetirada>>({})
  const [salvando, setSalvando] = useState(false)
  const [msg, setMsg] = useState<string | null>(null)

  const rodar = async (f: () => Promise<void>) => {
    setSalvando(true)
    setMsg(null)
    try {
      await f()
      aoMudar()
      return true
    } catch (e) {
      setMsg((e as Error).message)
      return false
    } finally {
      setSalvando(false)
    }
  }
  const salvar = async (e: React.FormEvent) => {
    e.preventDefault()
    if (valor == null || valor <= 0) { setMsg('Digite o valor da retirada.'); return }
    if (await rodar(() => lancarRetirada(s.socio_id, data, tipo, valor, obs.trim()))) {
      setAberto(false); setValor(null); setObs(''); setData(dataPadrao)
    }
  }
  const pode = s.pode_retirar

  return (
    <li className="rounded-xl border border-borda p-3 flex flex-col gap-3" aria-label={s.nome}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="font-semibold">{s.nome}{!s.ativo && <span className="text-suave font-normal"> · inativo</span>}</span>
        {s.ativo && !aberto && (
          <Botao variante="secundario" onClick={() => { setAberto(true); setMsg(null) }}>+ Retirada</Botao>
        )}
      </div>
      <dl className="grid gap-2 grid-cols-2 sm:grid-cols-4 text-sm">
        <div><dt className="text-suave">Saldo dos meses anteriores</dt><dd className={`font-bold ${cor(s.saldo_anterior)}`}>{reais(s.saldo_anterior)}</dd></div>
        <div>
          <dt className="text-suave">Direito do mês {terminou ? '(pelo resultado)' : '(retirada padrão)'}</dt>
          <dd className="font-bold">{s.direito == null ? 'sem retirada padrão' : reais(s.direito)}</dd>
        </div>
        <div><dt className="text-suave">Retirado no mês</dt><dd className="font-bold">{reais(s.retirado)}</dd></div>
        <div>
          <dt className="text-suave">{pode != null && pode < 0 ? 'Passou (desconta do mês seguinte)' : 'Ainda pode retirar'}</dt>
          <dd className={`font-bold ${cor(pode)}`}>{pode == null ? '—' : reais(Math.abs(pode))}</dd>
        </div>
      </dl>

      {s.lancamentos.length > 0 ? (
        <table className="w-full text-sm" aria-label={`Retiradas de ${s.nome}`}>
          <tbody>
            {s.lancamentos.map((l) => (
              <tr key={l.id} className="border-b border-borda">
                <td className="py-2 pr-3 whitespace-nowrap">{dataCurta(l.data)}</td>
                <td className="py-2 pr-3">{ROTULO_TIPO[l.tipo]}{l.observacao && <span className="text-suave"> · {l.observacao}</span>}</td>
                <td className="py-2 pr-3 text-right whitespace-nowrap font-semibold">{formatarReais(l.valor)}</td>
                <td className="py-2 text-right whitespace-nowrap">
                  {apagando === l.id ? (
                    <span className="inline-flex gap-2">
                      <Botao variante="perigo" disabled={salvando}
                        onClick={async () => { if (await rodar(() => apagarRetirada(l.id))) setApagando(null) }}>Apagar</Botao>
                      <Botao variante="discreto" onClick={() => setApagando(null)}>Cancelar</Botao>
                    </span>
                  ) : (
                    <Botao variante="discreto" className="min-w-24" onClick={() => setApagando(l.id)}>Apagar</Botao>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr>
              <td colSpan={4} className="pt-2 text-suave">
                Pró-labore {formatarReais(s.pro_labore)} + distribuição de lucros {formatarReais(s.distribuicao)}
              </td>
            </tr>
          </tfoot>
        </table>
      ) : (
        <p className="text-sm text-suave">Nenhuma retirada lançada neste mês.</p>
      )}

      {s.no_extrato.length > 0 && (
        <div className="rounded-xl border border-amarelo bg-aviso/40 p-3 flex flex-col gap-2">
          <p className="font-semibold">No extrato, falta lançar ({s.no_extrato.length})</p>
          <ul className="flex flex-col gap-2" aria-label={`No extrato, falta lançar: ${s.nome}`}>
            {s.no_extrato.map((l) => (
              <li key={l.id} className="flex flex-wrap items-center gap-2 text-sm">
                <span className="whitespace-nowrap">{dataCurta(l.data)}</span>
                <span className="font-semibold whitespace-nowrap">{formatarReais(l.valor)}</span>
                {l.nome && <span className="text-suave truncate max-w-48">{l.nome}</span>}
                <select className="campo ml-auto" aria-label={`Tipo da retirada de ${dataCurta(l.data)}`}
                  value={tipoExtrato[l.id] ?? l.tipo}
                  onChange={(e) => setTipoExtrato((t) => ({ ...t, [l.id]: e.target.value as TipoRetirada }))}>
                  <option value="pro_labore">Pró-labore</option>
                  <option value="distribuicao">Distribuição de lucros</option>
                </select>
                <Botao variante="secundario" disabled={salvando}
                  onClick={() => void rodar(() => lancarRetiradaExtrato(l.id, s.socio_id, tipoExtrato[l.id] ?? l.tipo))}>
                  Lançar
                </Botao>
              </li>
            ))}
          </ul>
        </div>
      )}

      {aberto && (
        <form onSubmit={salvar} aria-label={`Nova retirada de ${s.nome}`} className="flex flex-wrap items-end gap-3 rounded-xl bg-fundo p-3">
          <label className="flex flex-col gap-1 font-semibold">Data
            <input type="date" className="campo" value={data} required onChange={(e) => setData(e.target.value)} />
          </label>
          <label className="flex flex-col gap-1 font-semibold">Tipo
            <select className="campo" value={tipo} onChange={(e) => setTipo(e.target.value as TipoRetirada)}>
              <option value="pro_labore">Pró-labore (o que caiu na conta)</option>
              <option value="distribuicao">Distribuição de lucros</option>
            </select>
          </label>
          <div className="w-40"><CampoDinheiro rotulo="Valor" valor={valor} onChange={setValor} /></div>
          <label className="flex flex-col gap-1 font-semibold grow min-w-40">Observação
            <input className="campo" value={obs} maxLength={200} onChange={(e) => setObs(e.target.value)} />
          </label>
          <div className="flex gap-2">
            <Botao type="submit" disabled={salvando}>Salvar</Botao>
            <Botao variante="secundario" type="button" onClick={() => { setAberto(false); setMsg(null) }}>Cancelar</Botao>
          </div>
        </form>
      )}
      {msg && <p role="alert" className="text-erro font-semibold">{msg}</p>}
      {recibo && <div><BotaoRecibo mes={mes} socioId={s.socio_id} nome={s.nome} /></div>}
    </li>
  )
}
