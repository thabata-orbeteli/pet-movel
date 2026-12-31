import { useState } from 'react'
import { Link } from 'react-router'
import { useCarregar } from './Carregavel'
import GiroHistorico from './GiroHistorico'
import RetiradaNoGiro from './RetiradaNoGiro'
import SaldoConta from './SaldoConta'
import { carregarGiro, type FotoGiro, type MesSeguinte } from '../dados/giro'
import { rotuloMes } from '../lib/fechamento'
import { primeiroNome } from '../lib/acerto'
import { formatarReais } from '../lib/formatos'
import { INICIO_HISTORICO, mesCurto } from '../lib/indicadores'
import ComoCalcula from './ComoCalcula'

const reais = (v: number | null) => (v == null ? '—' : formatarReais(v))
const cor = (v: number | null) => (v == null || v === 0 ? '' : v > 0 ? 'text-verde' : 'text-erro')
const nomeMes = (m: string) => rotuloMes(m).split(' ')[0]

/** Relatórios › Metas › Giro da empresa (U30): saldo da conta + a receber − a pagar no fim do mês. */
export default function GiroEmpresa({ mes }: { mes: string }) {
  const { dados, erro, recarregar } = useCarregar(() => carregarGiro(mes), mes)
  // saldo gravado: refaz também o histórico, que compara os meses
  const [versao, setVersao] = useState(0)
  const salvou = () => {
    recarregar()
    setVersao((v) => v + 1)
  }
  const g = dados?.mes === mes ? dados : null
  const a = g?.atual
  const p = a?.a_pagar
  // Tata 31/12: o quadro mostra só o mês escolhido; a comparação fica no histórico, embaixo. Antes de dezembro/2026, só o saldo
  const antes = mes < INICIO_HISTORICO

  return (
    <section aria-labelledby="sec-giro" className="bg-white rounded-2xl border border-borda p-4 flex flex-col gap-4">
      <h2 id="sec-giro" className="font-titulo font-bold text-2xl uppercase">Giro da empresa</h2>
      {erro && <p role="alert" className="text-erro font-semibold">{erro}</p>}
      {!erro && !g && <p>Carregando…</p>}
      {g && a && antes && (
        <>
          <p>O giro começa em dezembro de 2026. Aqui fica só o saldo da conta.</p>
          <SaldoConta mes={mes} saldo={a.saldo_conta} extrato={a.saldo_extrato} aoSalvar={salvou} />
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
          {a.giro == null && <p className="text-lg">Digite o saldo da conta no fim de {nomeMes(mes)} para ver o giro.</p>}

          <SaldoConta mes={mes} saldo={a.saldo_conta} extrato={a.saldo_extrato} aoSalvar={salvou} />

          {a.atendimentos_sem_fatura > 0 && (
            <p role="note" className="rounded-lg bg-aviso p-3 font-semibold">
              {a.atendimentos_sem_fatura === 1 ? '1 atendimento finalizado ainda não está' : `${a.atendimentos_sem_fatura} atendimentos finalizados ainda não estão`} em
              fatura e não entra no a receber. <Link className="underline" to={`/admin/cobrar?mes=${mes.slice(0, 7)}`}>Gerar as faturas</Link>
            </p>
          )}

          <table className="w-full text-left">
            <caption className="text-left font-semibold pb-1">De onde vem o giro</caption>
            <thead><tr className="border-b border-borda"><th className="py-2 pr-3">Item</th><th className="py-2 pr-3 text-right">{nomeMes(mes)}</th></tr></thead>
            <tbody>
              {linhas(a).map(([t, valor, sinal]) => (
                <tr key={t} className="border-b border-borda">
                  <td className="py-2 pr-3">{sinal} {t}</td>
                  <td className="py-2 pr-3 text-right whitespace-nowrap">{reais(valor)}</td>
                </tr>
              ))}
              <tr className="font-bold">
                <td className="py-2 pr-3">= Giro</td>
                <td className={`py-2 pr-3 text-right whitespace-nowrap ${cor(a.giro)}`}>{reais(a.giro)}</td>
              </tr>
            </tbody>
          </table>
          {(a.socios ?? []).map((s) => <RetiradaNoGiro key={s.socio_id} mes={mes} s={s} aoMudar={salvou} />)}
          <MesesSeguintes meses={p.meses_seguintes ?? []} />
          <ComoCalcula>
            Despesas dos meses seguintes: tudo que já está lançado para depois de {nomeMes(mes)}. Boleto é o que foi lançado fora da
            fatura (contas fixas só do mês seguinte). Cartão é a fatura do mês seguinte, se já foi importada, e as parcelas que
            ainda vão cair. A conta pessoal do sócio e a que ele já levou no Pix da retirada ficam fora.
            A receber: faturas até o mês menos o que foi pago até o último dia ({a.clientes_devendo} {a.clientes_devendo === 1 ? 'cliente devendo' : 'clientes devendo'}).
            Prestadores: semanas não pagas até o último dia; a semana que vira o mês conta só os dias até o último dia.
            Caixa das vans: o último caixa de cada van no mês (fechado: o que foi contado). Reservas: o que já foi guardado
            para as férias dos prestadores e ainda não foi usado.
            Falta o sócio receber: a mesma conta do "Ainda pode retirar" de Sócios; o que ele pega até o fim do mês já sai daqui.
            Se pegou a mais, conta zero e desconta dele no mês seguinte. O que os clientes de parceiro pagam direto para o sócio
            entra no a receber e sai na linha dele.
          </ComoCalcula>
        </>
      )}
      <GiroHistorico key={versao} mes={mes} />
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

/** Partes do giro do mês; as que são raras só aparecem quando têm valor. */
function linhas(x: FotoGiro): [string, number | null, string][] {
  const p = x.a_pagar
  const seTiver = (t: string, v: number | undefined, sinal: string): [string, number, string][] => (v ? [[t, v, sinal]] : [])
  return [
    ['Saldo da conta', x.saldo_conta, ''],
    ['Dinheiro em caixa nas vans', x.caixa_vans, '+'],
    ...seTiver('Dinheiro em caixa com o sócio (suprimentos)', x.dinheiro_socio_caixa, '+'),
    ...seTiver('Dinheiro para prestadores com o sócio', x.dinheiro_socio_prestadores, '+'),
    ['A receber dos clientes', x.a_receber, '+'],
    ['Despesas dos meses seguintes: Boleto', p.boleto_seguintes ?? 0, '−'],
    ['Despesas dos meses seguintes: Cartão', p.cartao_seguintes ?? 0, '−'],
    ...seTiver('Contas vencidas sem pagar', p.contas, '−'),
    ...seTiver('Fatura do cartão vencida sem pagar', p.cartao, '−'),
    ['Semanas de prestadores em aberto', p.prestadores, '−'],
    ['Multas em aberto', p.multas, '−'],
    ['Reservas de férias dos prestadores', p.reservas, '−'],
    ...seTiver('Crédito de clientes (pagaram a mais)', p.credito_clientes, '−'),
    ...seTiver('A receber que vai direto para o sócio (parceiro)', x.parceiro_socio, '−'),
    ...(x.socios ?? []).map((s): [string, number, string] => [`Falta ${primeiroNome(s.nome)} receber`, Math.max(s.falta, 0), '−']),
  ]
}
