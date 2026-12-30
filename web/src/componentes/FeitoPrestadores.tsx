import { Fragment, useState } from 'react'
import Secao from './SecaoRelatorio'
import { useCarregar } from './Carregavel'
import { carregarFeitoNoMes, carregarFormaPrestadores, type LinhaPrestador } from '../dados/relatorios'
import { abasPrestadores } from '../lib/relatorios'
import ProducaoPrestadores, { soQuemDaBanho } from './ProducaoPrestadores'
import { Link } from 'react-router'
import { abasFeito, horasMin, rotuloSemana, totalFeito, type PartesFeito } from '../lib/feitoNoMes'
import { rotuloMes } from '../lib/fechamento'
import { formatarReais } from '../lib/formatos'
import ComoCalcula from './ComoCalcula'
import ComoForamPagos from './ComoForamPagos'
import { abaForma } from '../lib/formaPrestador'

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

/**
 * Quanto cada prestador fez e custou (U86): junta "Prestadores" (pets por dia, tempos) e "Quanto cada prestador fez"
 * (diárias, comissões, semana a semana; Thábata 19/12/2026), que carrega sozinho.
 */
export default function FeitoPrestadores({ mes, producao }: { mes: string; producao: LinhaPrestador[] }) {
  const { dados, erro } = useCarregar(() => carregarFeitoNoMes(mes), mes)
  const forma = useCarregar(async () => ({ mes, linhas: await carregarFormaPrestadores(mes) }), mes)
  const pg = forma.dados?.mes === mes ? forma.dados.linhas : null
  const [aberto, setAberto] = useState<string | null>(null)
  const f = dados?.mes === mes ? dados : null
  return (
    <Secao titulo="Quanto cada prestador fez e custou"
      planilha={f && pg ? { mes: rotuloMes(mes), abas: () => [...abasPrestadores(soQuemDaBanho(producao)), ...abasFeito(f), abaForma(pg)] } : undefined}>
      <h3 className="font-titulo font-bold text-xl uppercase">O que cada um fez</h3>
      <ProducaoPrestadores linhas={soQuemDaBanho(producao)} />
      <h3 className="font-titulo font-bold text-xl uppercase">Quanto cada um custou</h3>
      {erro && <p role="alert" className="text-erro font-semibold">{erro}</p>}
      {!f && !erro && <p>Carregando…</p>}
      {f && f.pessoas.length === 0 && <p className="text-suave">Ninguém trabalhou neste mês.</p>}
      {f && f.pessoas.length > 0 && (
        <div className="overflow-x-auto">
          <table className="w-full text-sm" aria-label="Quanto cada um custou">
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
      <p className="text-sm text-suave">Tudo o que cada um fez no mês, pago ou não. Toque no nome para ver por semana. O valor da nota de cada um fica no fim de <Link className="underline" to="/admin/prestadores">Equipe › Prestadores</Link>.</p>
      <h3 className="font-titulo font-bold text-xl uppercase">Como cada um foi pago</h3>
      {forma.erro && <p role="alert" className="text-erro font-semibold">{forma.erro}</p>}
      {!pg && !forma.erro && <p>Carregando…</p>}
      {pg && <ComoForamPagos linhas={pg} mes={mes} />}
      <ComoCalcula>
        O que cada um fez dentro do mês, pago ou não: diárias dos dias na escala (inclusive os que ainda vão chegar,
        marcados como previstas), horas pelo ponto, comissões e G dos atendimentos finalizados. A semana que atravessa a
        virada do mês entra só com os dias do mês; o extra, que é da semana, entra no mês do sábado. Toque no nome para
        ver semana a semana. Vales são adiantamento e não diminuem o total.
      </ComoCalcula>
    </Secao>
  )
}
