import { Fragment, useState } from 'react'
import Secao from './SecaoRelatorio'
import { useCarregar } from './Carregavel'
import { carregarFeitoNoMes } from '../dados/relatorios'
import { abasFeito, horasMin, rotuloSemana, totalFeito, type PartesFeito } from '../lib/feitoNoMes'
import { rotuloMes } from '../lib/fechamento'
import { formatarReais } from '../lib/formatos'
import ComoCalcula from './ComoCalcula'

const reais = (v: number) => (v ? formatarReais(v) : '—')

function Celulas({ x }: { x: PartesFeito }) {
  const td = 'py-2 pr-3 text-right whitespace-nowrap'
  return (
    <>
      <td className={td}>
        {x.diarias ? `${x.diarias} · ${formatarReais(x.valor_diarias)}` : '—'}
        {x.previstas > 0 && <span className="block text-xs text-suave">{x.previstas} {x.previstas === 1 ? 'prevista' : 'previstas'}</span>}
      </td>
      <td className={td}>{x.minutos ? `${horasMin(x.minutos)} · ${formatarReais(x.valor_horas)}` : '—'}</td>
      <td className={td}>{reais(x.comissoes)}</td>
      <td className={td}>{x.qtd_g ? `${x.qtd_g} · ${formatarReais(x.valor_g)}` : '—'}</td>
      <td className={td}>{reais(x.extra)}</td>
      <td className={`${td} font-bold`}>{formatarReais(x.total)}</td>
      <td className={`${td} text-suave`}>{reais(x.vales)}</td>
    </>
  )
}

/** Quanto cada prestador fez no mês: semanas, diárias, comissões (Thábata 19/12/2026). Carrega sozinho. */
export default function FeitoPrestadores({ mes }: { mes: string }) {
  const { dados, erro } = useCarregar(() => carregarFeitoNoMes(mes), mes)
  const [aberto, setAberto] = useState<string | null>(null)
  const f = dados?.mes === mes ? dados : null
  return (
    <Secao titulo="Quanto cada prestador fez" planilha={f ? { mes: rotuloMes(mes), abas: () => abasFeito(f) } : undefined}>
      {erro && <p role="alert" className="text-erro font-semibold">{erro}</p>}
      {!f && !erro && <p>Carregando…</p>}
      {f && f.pessoas.length === 0 && <p className="text-suave">Ninguém trabalhou neste mês.</p>}
      {f && f.pessoas.length > 0 && (
        <div className="overflow-x-auto">
          <table className="w-full text-sm" aria-label="Quanto cada prestador fez">
            <thead>
              <tr className="text-left border-b border-borda">
                <th className="py-2 pr-3">Prestador</th>
                {['Diárias', 'Horas', 'Comissões', 'G', 'Extra', 'Total feito', 'Vales'].map((c) => (
                  <th key={c} className="py-2 pr-3 text-right whitespace-nowrap">{c}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {f.pessoas.map((p) => (
                <Fragment key={p.prestador_id}>
                  <tr className="border-b border-borda">
                    <th scope="row" className="py-1 pr-3 text-left">
                      <button type="button" className="min-h-11 font-semibold text-left" aria-expanded={aberto === p.prestador_id}
                        onClick={() => setAberto(aberto === p.prestador_id ? null : p.prestador_id)}>
                        {aberto === p.prestador_id ? '▾' : '▸'} {p.nome}
                      </button>
                    </th>
                    <Celulas x={p} />
                  </tr>
                  {aberto === p.prestador_id && p.semanas.map((s) => (
                    <tr key={s.semana} className="border-b border-borda bg-fundo">
                      <th scope="row" className="py-2 pr-3 pl-6 text-left font-normal">
                        Semana {rotuloSemana(s)}
                        {s.motivo_extra && <span className="block text-xs text-suave">Extra: {s.motivo_extra}</span>}
                      </th>
                      <Celulas x={s} />
                    </tr>
                  ))}
                </Fragment>
              ))}
              <tr className="font-bold">
                <th scope="row" className="py-2 pr-3 text-left">Total</th>
                <Celulas x={totalFeito(f.pessoas)} />
              </tr>
            </tbody>
          </table>
        </div>
      )}
      <p className="text-sm text-suave">Tudo o que cada um fez no mês, pago ou não. Toque no nome para ver por semana. Para a NF, veja NF do mês.</p>
      <ComoCalcula>
        O que cada um fez dentro do mês, pago ou não: diárias dos dias na escala (inclusive os que ainda vão chegar,
        marcados como previstas), horas pelo ponto, comissões e G dos atendimentos finalizados. A semana que atravessa a
        virada do mês entra só com os dias do mês; o extra, que é da semana, entra no mês do sábado. Toque no nome para
        ver semana a semana. Vales são adiantamento e não diminuem o total. Para o valor da nota fiscal (semanas pagas),
        veja NF do mês.
      </ComoCalcula>
    </Secao>
  )
}
