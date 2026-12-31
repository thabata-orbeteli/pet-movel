import { useMemo, useState } from 'react'
import { Link } from 'react-router'
import Secao from './SecaoRelatorio'
import { useCarregar } from './Carregavel'
import { carregarResumoDespesas } from '../dados/resumoDespesas'
import { rotuloMes } from '../lib/fechamento'
import { formatarReais } from '../lib/formatos'
import { abasResumoDespesas, agruparSaidas, numerosSaidas, percentual } from '../lib/resumoDespesas'

const td = 'py-2 pr-3 text-right whitespace-nowrap'
const mesCurto = (mes: string) => rotuloMes(mes).split(' ')[0]

/** Diferença para o mês anterior: gastar mais é vermelho (▲), gastar menos é verde (▼). */
function Diferenca({ v, sufixo = '' }: { v: number; sufixo?: string }) {
  if (Math.abs(v) < 0.005) return <span className="text-suave">igual{sufixo}</span>
  return (
    <span className={v > 0 ? 'text-erro font-semibold' : 'text-verde font-semibold'}>
      {v > 0 ? '▲' : '▼'} {formatarReais(Math.abs(v))}{sufixo}
    </span>
  )
}

/** U108 · Saídas do mês (Relatórios › Dinheiro › Para onde foi; até 23/12 "Despesas do mês", em Resultados): todas as saídas por grupo e categoria, com o mês anterior. */
export default function ResumoDespesas({ mes }: { mes: string }) {
  const { dados, erro } = useCarregar(() => carregarResumoDespesas(mes), mes)
  const r = dados?.mes === mes ? dados : null
  const grupos = useMemo(() => (r ? agruparSaidas(r.linhas) : []), [r])
  const [abertos, setAbertos] = useState<Set<string>>(new Set())
  const total = grupos.reduce((a, g) => a + g.valor, 0)
  const maior = Math.max(0, ...grupos.map((g) => g.valor))
  const totalAnt = grupos.reduce((a, g) => a + g.anterior, 0)
  const ant = r ? mesCurto(r.anterior) : ''
  return (
    <Secao titulo="Para onde foi o dinheiro"
      planilha={r ? { mes: rotuloMes(mes), abas: () => abasResumoDespesas(grupos, rotuloMes(mes), rotuloMes(r.anterior), r.retirada) } : undefined}>
      {erro && <p role="alert" className="text-erro font-semibold">{erro}</p>}
      {!r && !erro && <p>Carregando…</p>}
      {r && grupos.length === 0 && <p>Nenhuma saída em {rotuloMes(mes)} nem em {rotuloMes(r.anterior)}.</p>}
      {r && grupos.length > 0 && (
        <>
          <dl className="grid grid-cols-2 md:grid-cols-4 gap-2">
            {numerosSaidas(grupos).map((n) => (
              <div key={n.rotulo} className="rounded-xl border border-borda p-3">
                <dt className="text-sm text-suave">{n.rotulo}</dt>
                <dd className="font-titulo font-bold text-2xl">{formatarReais(n.valor)}</dd>
                <dd className="text-sm"><Diferenca v={n.valor - n.anterior} sufixo={` vs ${ant}`} /></dd>
              </div>
            ))}
          </dl>
          <p className="text-sm text-suave">
            <strong>Conta no vencimento</strong>, mesmo que ainda não tenha sido paga; “Entradas e saídas” conta no dia do pagamento, por isso os
            totais podem ser diferentes. Só para consultar: para lançar ou pagar, abra <Link to={`/admin/despesas?mes=${mes.slice(0, 7)}`} className="font-semibold underline">Financeiro › Despesas</Link>.
          </p>
          <div className="overflow-x-auto rolagem">
            <table className="w-full text-sm" aria-label="Para onde foi o dinheiro">
              <thead>
                <tr className="text-left border-b border-borda">
                  <th className="py-2 pr-3">Grupo / categoria</th>
                  <th className="max-md:hidden w-1/4"><span className="sr-only">Tamanho</span></th>
                  <th className={td}>{mesCurto(mes)}</th>
                  <th className={td}>% do total</th>
                  <th className={td}>{ant}</th>
                  <th className={td}>Diferença</th>
                  <th className="py-2 pr-3"><span className="sr-only">Tela de origem</span></th>
                </tr>
              </thead>
              <tbody>
                {grupos.flatMap((g) => {
                  const aberto = abertos.has(g.grupo)
                  const pc = percentual(g.valor, total)
                  return [
                    <tr key={g.grupo} className="border-b border-borda bg-fundo">
                      <th scope="row" className="py-2 pr-3 text-left">
                        <button type="button" className="font-semibold text-left min-h-11" aria-expanded={aberto}
                          onClick={() => setAbertos((x) => { const n = new Set(x); if (n.has(g.grupo)) n.delete(g.grupo); else n.add(g.grupo); return n })}>
                          {aberto ? '▾' : '▸'} {g.grupo}
                        </button>
                      </th>
                      <td className="max-md:hidden pr-3">
                        <span aria-hidden="true" className="block h-1.5 rounded bg-borda overflow-hidden">
                          <span className="block h-full rounded-r bg-amarelo" style={{ width: `${maior > 0 ? Math.max(0, (g.valor / maior) * 100) : 0}%` }} />
                        </span>
                      </td>
                      <td className={`${td} font-semibold`}>{formatarReais(g.valor)}</td>
                      <td className={td}>{pc == null ? '—' : `${pc}%`}</td>
                      <td className={td}>{formatarReais(g.anterior)}</td>
                      <td className={td}><Diferenca v={g.valor - g.anterior} /></td>
                      <td className="py-2 pr-3 whitespace-nowrap">
                        {g.link && <Link to={g.link.para} className="font-semibold underline text-sm">{g.link.rotulo}</Link>}
                      </td>
                    </tr>,
                    ...(aberto ? g.categorias.map((c) => {
                      const p = percentual(c.valor, total)
                      return (
                        <tr key={`${g.grupo}|${c.categoria}`} className="border-b border-borda">
                          <th scope="row" className="py-2 pr-3 pl-6 text-left font-normal">{c.categoria}</th>
                          <td className="max-md:hidden" />
                          <td className={td}>{formatarReais(c.valor)}</td>
                          <td className={td}>{p == null ? '—' : `${p}%`}</td>
                          <td className={td}>{formatarReais(c.anterior)}</td>
                          <td className={td}><Diferenca v={c.valor - c.anterior} /></td>
                          <td />
                        </tr>
                      )
                    }) : []),
                  ]
                })}
                <tr className="font-bold border-t-2 border-escuro">
                  <th scope="row" className="py-2 pr-3 text-left">Total de saídas</th>
                  <td className="max-md:hidden" />
                  <td className={td}>{formatarReais(total)}</td>
                  <td className={td}>100%</td>
                  <td className={td}>{formatarReais(totalAnt)}</td>
                  <td className={td}><Diferenca v={total - totalAnt} /></td>
                  <td />
                </tr>
              </tbody>
            </table>
          </div>
          <p className="text-sm text-suave">
            {r.retirada != null && <>Fora deste total: retiradas dos sócios <strong>{formatarReais(r.retirada)}</strong> (não são despesa). </>}
            Despesa e cartão contam no mês do vencimento, igual à tela Despesas; caixa das vans no dia do caixa; prestadores como no
            Resultado do mês (vale é adiantamento, já está dentro). Reservas guardadas não entram (o dinheiro não sai). Multa entra
            pela despesa em que foi paga.
          </p>
        </>
      )}
    </Secao>
  )
}
