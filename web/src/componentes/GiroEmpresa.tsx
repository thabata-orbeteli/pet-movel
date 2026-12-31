import { Link } from 'react-router'
import { useCarregar } from './Carregavel'
import GiroHistorico from './GiroHistorico'
import SaldoConta from './SaldoConta'
import { carregarGiro, type GiroEmpresa as Giro, type MesSeguinte } from '../dados/giro'
import { rotuloMes } from '../lib/fechamento'
import { formatarReais } from '../lib/formatos'
import { INICIO_HISTORICO, mesCurto } from '../lib/indicadores'
import ComoCalcula from './ComoCalcula'

const reais = (v: number | null) => (v == null ? '—' : formatarReais(v))
const cor = (v: number | null) => (v == null || v === 0 ? '' : v > 0 ? 'text-verde' : 'text-erro')
const nomeMes = (m: string) => rotuloMes(m).split(' ')[0]

/** Relatórios › Metas › Giro da empresa (U30): saldo da conta + a receber − a pagar no fim do mês. */
export default function GiroEmpresa({ mes }: { mes: string }) {
  const { dados, erro, recarregar } = useCarregar(() => carregarGiro(mes), mes)
  const g = dados?.mes === mes ? dados : null
  const a = g?.atual
  const p = a?.a_pagar
  // Tata 31/12: o app começou em dezembro/2026; novembro está pela metade, então só guarda o saldo e não entra na comparação
  const antes = mes < INICIO_HISTORICO
  const compara = !!g && g.anterior.mes >= INICIO_HISTORICO

  return (
    <section aria-labelledby="sec-giro" className="bg-white rounded-2xl border border-borda p-4 flex flex-col gap-4">
      <h2 id="sec-giro" className="font-titulo font-bold text-2xl uppercase">Giro da empresa</h2>
      {erro && <p role="alert" className="text-erro font-semibold">{erro}</p>}
      {!erro && !g && <p>Carregando…</p>}
      {g && a && antes && (
        <>
          <p>O giro começa em dezembro de 2026. Aqui fica só o saldo da conta.</p>
          <SaldoConta mes={mes} saldo={a.saldo_conta} extrato={a.saldo_extrato} aoSalvar={recarregar} />
        </>
      )}
      {g && a && p && !antes && (
        <>
          <p className="text-sm text-suave">
            Giro = dinheiro + a receber − o que a empresa deve, no último dia de {rotuloMes(mes)}.
            {!g.mes_terminou && ' Mês em andamento: os números ainda mudam.'}
          </p>
          <dl className="grid gap-3 grid-cols-2 sm:grid-cols-4">
            {([
              ['Saldo da conta', a.saldo_conta == null ? 'não digitado' : reais(a.saldo_conta), ''],
              ['A receber dos clientes', reais(a.a_receber), ''],
              ['A pagar', reais(p.total), ''],
              ['Giro', a.giro == null ? '—' : reais(a.giro), cor(a.giro)],
            ] as const).map(([t, v, k]) => (
              <div key={t} className="rounded-xl bg-fundo p-3">
                <dt className="text-sm text-suave">{t}</dt>
                <dd className={`text-xl font-bold ${k}`}>{v}</dd>
              </div>
            ))}
          </dl>
          <p className="text-lg">{frase(g)}</p>

          <SaldoConta mes={mes} saldo={a.saldo_conta} extrato={a.saldo_extrato} aoSalvar={recarregar} />

          {a.atendimentos_sem_fatura > 0 && (
            <p role="note" className="rounded-lg bg-aviso p-3 font-semibold">
              {a.atendimentos_sem_fatura === 1 ? '1 atendimento finalizado ainda não está' : `${a.atendimentos_sem_fatura} atendimentos finalizados ainda não estão`} em
              fatura e não entra no a receber. <Link className="underline" to={`/admin/cobrar?mes=${mes.slice(0, 7)}`}>Gerar as faturas</Link>
            </p>
          )}

          <table className="w-full text-left">
            <caption className="text-left font-semibold pb-1">De onde vem o giro</caption>
            <thead><tr className="border-b border-borda"><th className="py-2 pr-3">Item</th><th className="py-2 pr-3 text-right">{nomeMes(mes)}</th>{compara && <th className="py-2 pr-3 text-right">{nomeMes(g.anterior.mes)}</th>}</tr></thead>
            <tbody>
              {linhas(g, compara).map(([t, atual, ant, sinal]) => (
                <tr key={t} className="border-b border-borda">
                  <td className="py-2 pr-3">{sinal} {t}</td>
                  <td className="py-2 pr-3 text-right whitespace-nowrap">{reais(atual)}</td>
                  {compara && <td className="py-2 pr-3 text-right whitespace-nowrap">{reais(ant)}</td>}
                </tr>
              ))}
              <tr className="font-bold">
                <td className="py-2 pr-3">= Giro</td>
                <td className={`py-2 pr-3 text-right whitespace-nowrap ${cor(a.giro)}`}>{reais(a.giro)}</td>
                {compara && <td className={`py-2 pr-3 text-right whitespace-nowrap ${cor(g.anterior.giro)}`}>{reais(g.anterior.giro)}</td>}
              </tr>
            </tbody>
          </table>
          <MesesSeguintes meses={p.meses_seguintes ?? []} />
          <ComoCalcula>
            Despesas dos meses seguintes: tudo que já está lançado para depois de {nomeMes(mes)}. Boleto é o que foi lançado fora da
            fatura (contas fixas só do mês seguinte). Cartão é a fatura do mês seguinte, se já foi importada, e as parcelas que
            ainda vão cair. A conta pessoal do sócio e a que ele já levou no Pix da retirada ficam fora.
            A receber: faturas até o mês menos o que foi pago até o último dia ({a.clientes_devendo} {a.clientes_devendo === 1 ? 'cliente devendo' : 'clientes devendo'}).
            Prestadores: semanas não pagas até o último dia; a semana que vira o mês conta só os dias até o último dia.
            Caixa das vans: o último caixa de cada van no mês (fechado: o que foi contado). Reservas: o que já foi guardado
            para as férias dos prestadores e ainda não foi usado.
          </ComoCalcula>
        </>
      )}
      <GiroHistorico mes={mes} />
      {/* Tata 20/12: saiu o "Giro num dia" (o componente GiroNoDia fica no código, sem uso) */}
    </section>
  )
}

/** Tata 30/12: as despesas dos meses seguintes, mês a mês, para conferir com a tela Despesas. */
function MesesSeguintes({ meses }: { meses: MesSeguinte[] }) {
  if (meses.length === 0) return null
  return (
    <div className="overflow-x-auto rolagem">
      <table className="w-full text-left">
        <caption className="text-left font-semibold pb-1">Despesas dos meses seguintes, mês a mês</caption>
        <thead>
          <tr className="border-b border-borda">
            <th className="py-2 pr-3">Mês</th><th className="py-2 pr-3 text-right">Boleto</th>
            <th className="py-2 pr-3 text-right">Cartão</th><th className="py-2 pr-3 text-right">Total</th>
          </tr>
        </thead>
        <tbody>
          {meses.map((m) => (
            <tr key={m.mes} className="border-b border-borda">
              <th scope="row" className="py-2 pr-3 font-normal whitespace-nowrap">
                <Link className="underline" to={`/admin/despesas?mes=${m.mes.slice(0, 7)}`}>{mesCurto(m.mes)}</Link>
              </th>
              <td className="py-2 pr-3 text-right whitespace-nowrap">{reais(m.boleto)}</td>
              <td className="py-2 pr-3 text-right whitespace-nowrap">{reais(m.cartao)}</td>
              <td className="py-2 pr-3 text-right whitespace-nowrap font-semibold">{reais(m.boleto + m.cartao)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

/** Linhas que só aparecem quando têm valor olham o mês anterior só se ele estiver na tabela (`compara`). */
function linhas(g: Giro, compara: boolean) {
  const x = g.atual
  const y = g.anterior
  const l: [string, number | null, number | null, string][] = [
    ['Saldo da conta', x.saldo_conta, y.saldo_conta, ''],
    ['Dinheiro em caixa nas vans', x.caixa_vans, y.caixa_vans, '+'],
    ...([['Dinheiro em caixa com o sócio (suprimentos)', x.dinheiro_socio_caixa ?? 0, y.dinheiro_socio_caixa ?? 0, '+'],
      ['Dinheiro para prestadores com o sócio', x.dinheiro_socio_prestadores ?? 0, y.dinheiro_socio_prestadores ?? 0, '+'],
    ] as [string, number, number, string][]).filter(([, m, n]) => m || (compara && n)),
    ['A receber dos clientes', x.a_receber, y.a_receber, '+'],
    ['Despesas dos meses seguintes: Boleto', x.a_pagar.boleto_seguintes ?? 0, y.a_pagar.boleto_seguintes ?? 0, '−'],
    ['Despesas dos meses seguintes: Cartão', x.a_pagar.cartao_seguintes ?? 0, y.a_pagar.cartao_seguintes ?? 0, '−'],
    ...([['Contas vencidas sem pagar', x.a_pagar.contas, y.a_pagar.contas, '−'],
      ['Fatura do cartão vencida sem pagar', x.a_pagar.cartao, y.a_pagar.cartao, '−'],
    ] as [string, number, number, string][]).filter(([, m, n]) => m || (compara && n)),
    ['Semanas de prestadores em aberto', x.a_pagar.prestadores, y.a_pagar.prestadores, '−'],
    ['Multas em aberto', x.a_pagar.multas, y.a_pagar.multas, '−'],
    ['Reservas de férias dos prestadores', x.a_pagar.reservas, y.a_pagar.reservas, '−'],
  ]
  if (x.a_pagar.credito_clientes || (compara && y.a_pagar.credito_clientes)) {
    l.push(['Crédito de clientes (pagaram a mais)', x.a_pagar.credito_clientes, y.a_pagar.credito_clientes, '−'])
  }
  return l
}

function frase(g: Giro): string {
  if (g.atual.giro == null) return `Digite o saldo da conta no fim de ${nomeMes(g.mes)} para ver o giro.`
  if (g.anterior.mes < INICIO_HISTORICO) return 'A comparação com o mês anterior começa em janeiro de 2027.'
  if (g.variacao == null) return `Sem o giro de ${nomeMes(g.anterior.mes)} (falta o saldo da conta daquele mês) para comparar.`
  if (g.variacao === 0) return `A empresa ficou igual a ${nomeMes(g.anterior.mes)}.`
  return `Contra ${nomeMes(g.anterior.mes)}, a empresa ${g.variacao > 0 ? 'cresceu' : 'diminuiu'} ${formatarReais(Math.abs(g.variacao))}.`
}
