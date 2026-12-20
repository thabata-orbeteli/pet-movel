import { useState } from 'react'
import Botao from './Botao'
import BotaoRecibo from './BotaoRecibo'
import CampoDinheiro from './CampoDinheiro'
import { useCarregar } from './Carregavel'
import { carregarRetirada, confirmarRetirada } from '../dados/retirada'
import { formatarReais } from '../lib/formatos'
import { motivoSugestao } from '../lib/retirada'
import ComoCalcula from './ComoCalcula'

const reais = (v: number | null) => (v == null ? '—' : formatarReais(v))
const cor = (v: number | null) => (v == null || v === 0 ? '' : v > 0 ? 'text-verde' : 'text-erro')

/** Aba "Previsão" › Retirada do sócio e Capital Pet (U27). */
export default function RetiradaSocio({ mes }: { mes: string }) {
  const { dados, erro, recarregar } = useCarregar(() => carregarRetirada(mes), mes)
  const [outro, setOutro] = useState<Record<string, number | null>>({})
  const [msg, setMsg] = useState<string | null>(null)
  const [salvando, setSalvando] = useState(false)
  const r = dados?.mes === mes ? dados : null
  if (erro) return <p role="alert" className="text-erro font-semibold">{erro}</p>
  if (!r) return <p>Carregando…</p>
  const c = r.confirmada

  const confirmar = async (socioId: string, valor: number | null) => {
    setSalvando(true)
    setMsg(null)
    try {
      await confirmarRetirada(mes, socioId, valor)
      setOutro((o) => ({ ...o, [socioId]: null }))
      recarregar()
    } catch (e) {
      setMsg((e as Error).message)
    } finally {
      setSalvando(false)
    }
  }

  return (
    <section aria-labelledby="sec-retirada" className="bg-white rounded-2xl border border-borda p-4 flex flex-col gap-4">
      <h2 id="sec-retirada" className="font-titulo font-bold text-2xl uppercase">Retirada dos sócios e Capital Pet</h2>
      <dl className="grid gap-3 grid-cols-2 sm:grid-cols-4">
        {([
          ['Resultado do mês (vans somadas)', reais(r.resultado), cor(r.resultado)],
          ['Retirada sugerida (sócios somados)', reais(r.sugerida), ''],
          ['Retirada confirmada (sócios somados)', c ? reais(c.valor) : 'não confirmada', ''],
          ['Capital Pet do mês', reais(r.capital_pet), cor(r.capital_pet)],
        ] as const).map(([t, v, k]) => (
          <div key={t} className="rounded-xl bg-fundo p-3">
            <dt className="text-sm text-suave">{t}</dt>
            <dd className={`text-xl font-bold ${k}`}>{v}</dd>
          </div>
        ))}
      </dl>
      <p className="text-sm text-suave">{motivoSugestao(r)}</p>

      {r.socios.length > 0 && (
        <ul className="flex flex-col gap-3" aria-label="Retirada de cada sócio">
          {r.socios.map((s) => (
            <li key={s.socio_id} className="rounded-xl border border-borda p-3 flex flex-col gap-2">
              <div className="flex flex-wrap justify-between gap-2">
                <span className="font-semibold">{s.nome}{!s.ativo && <span className="text-suave font-normal"> · inativo</span>}</span>
                <span className="text-sm text-suave">
                  padrão {reais(s.retirada_padrao)} · pró-labore {reais(s.pro_labore_padrao)} · sugestão {reais(s.sugerida)}
                </span>
              </div>
              {s.confirmada ? (
                <p className="text-sm">
                  Confirmada: <strong>{formatarReais(s.confirmada.valor)}</strong> (pró-labore {formatarReais(s.confirmada.pro_labore)}
                  {' '}+ distribuição de lucros {formatarReais(s.confirmada.distribuicao)})
                </p>
              ) : (
                <p className="text-sm text-suave">Ainda não confirmada.</p>
              )}
              {s.confirmada && s.confirmada.distribuicao > 0 && (
                <div><BotaoRecibo mes={mes} socioId={s.socio_id} nome={s.nome} /></div>
              )}
              {s.ativo && (
                <div className="flex flex-wrap items-end gap-3">
                  {s.sugerida != null && (
                    <Botao onClick={() => confirmar(s.socio_id, null)} disabled={salvando}>
                      Peguei isso ({formatarReais(s.sugerida)})
                    </Botao>
                  )}
                  <div className="w-48">
                    <CampoDinheiro rotulo={`Ou quanto ${s.nome} pegou`} valor={outro[s.socio_id] ?? null}
                      onChange={(v) => setOutro((o) => ({ ...o, [s.socio_id]: v }))} />
                  </div>
                  <Botao variante="secundario" onClick={() => { const v = outro[s.socio_id]; if (v != null) confirmar(s.socio_id, v) }}
                    disabled={salvando || outro[s.socio_id] == null}>
                    Confirmar este valor
                  </Botao>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
      {r.socios_pendentes > 0 && c && (
        <p className="text-sm font-semibold">Falta confirmar {r.socios_pendentes === 1 ? '1 sócio' : `${r.socios_pendentes} sócios`}.</p>
      )}
      {msg && <p role="alert" className="text-erro font-semibold">{msg}</p>}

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
      <p className="text-sm text-suave">Sugestão = a retirada padrão dos sócios, ou o resultado se for menor. Capital Pet = resultado − retirada.</p>
      <ComoCalcula>
        A retirada não é despesa da van: vem depois do resultado. Sugestão = a soma das retiradas padrão dos sócios, ou o
        resultado se for menor (zero se negativo), dividida pela retirada padrão de cada um. Pró-labore = o de cada sócio
        (ou o valor retirado, se menor); distribuição = o resto. Capital Pet = resultado − retirada; o
        acumulado soma os meses com retirada confirmada. Cada van paga uma parte da retirada proporcional ao resultado dela; van com resultado zero ou negativo não paga. Confirmar de novo corrige o valor.
      </ComoCalcula>
    </section>
  )
}
