import { useState } from 'react'
import BotaoPlanilha from './BotaoPlanilha'
import ListaBusca from './ListaBusca'
import { useCarregar } from './Carregavel'
import { carregarIndicadores } from '../dados/indicadores'
import { Link } from 'react-router'
import { inicioMes, rotuloMes } from '../lib/fechamento'
import { formatarReais } from '../lib/formatos'
import { abasIndicadores, encaixarHistorico, janelaHistorico, linhasHistorico, linhasIndicadores, mesCurto, type PrevisaoIndicadores } from '../lib/indicadores'
import { hojeISO } from '../lib/prestadores'
import ComoCalcula from './ComoCalcula'

const reais = (v: number | null) => (v == null ? '—' : formatarReais(v))
const numero = (v: number | null) => (v == null ? '—' : v.toLocaleString('pt-BR', { maximumFractionDigits: 1 }))
const valor = (dinheiro: boolean, v: number | null) => (dinheiro ? reais(v) : numero(v))
const cor = (v: number | null) => (v == null || v === 0 ? '' : v > 0 ? 'text-verde' : 'text-erro')

const PERIODOS = [3, 6, 12, 24, 36].map((n) => ({ valor: String(n), rotulo: `${n} meses` }))

/** Indicadores do mês escolhido + histórico na janela que começa em dezembro/2026 (pede ao banco de novo só quando a janela passa do mês). */
async function carregar(mes: string, meses: number): Promise<PrevisaoIndicadores> {
  const mesHoje = inicioMes(hojeISO())
  const j = janelaHistorico(mes, meses, mesHoje)
  const [p, h] = await Promise.all([
    carregarIndicadores(mes, meses),
    j.consulta === mes ? null : carregarIndicadores(j.consulta, meses),
  ])
  return { ...p, historico: encaixarHistorico((h ?? p).historico, j, mesHoje) }
}

const th = 'py-2 pr-3 text-right whitespace-nowrap'
const td = 'py-2 pr-3 text-right whitespace-nowrap'
/** nome da linha parado à esquerda quando a tabela rola para o lado */
const fixa = 'sticky left-0 z-10 bg-white'

/** Metas e previsão › Indicadores, histórico de 12 meses e despesas por categoria (U26). */
export default function IndicadoresPrevisao({ mes }: { mes: string }) {
  const [meses, setMeses] = useState(12)
  const { dados, erro } = useCarregar(() => carregar(mes, meses), `${mes}-${meses}`)
  const p = dados?.mes === mes && dados.historico.meses.length === meses ? dados : null
  if (erro) return <p role="alert" className="text-erro font-semibold">{erro}</p>
  if (!p) return <p>Carregando…</p>
  const vans = p.indicadores.vans
  return (
    <section aria-labelledby="sec-indicadores" className="bg-white rounded-2xl border border-borda p-4 flex flex-col gap-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="sec-indicadores" className="font-titulo font-bold text-2xl uppercase">Indicadores</h2>
        <BotaoPlanilha relatorio="Relatório Indicadores" mes={rotuloMes(mes)} abas={() => abasIndicadores(p)} />
      </div>

      <div className="overflow-x-auto rolagem">
        <table className="w-full text-sm" aria-label="Indicadores do mês">
          <thead>
            <tr className="text-left border-b border-borda">
              <th className="py-2 pr-3">Indicador</th>
              <th className={th}>Total</th>
              {vans.map((v) => <th key={v.van_id} className={th}>{v.nome}</th>)}
            </tr>
          </thead>
          <tbody>
            {linhasIndicadores(p).map((l) => (
              <tr key={l.rotulo} className="border-b border-borda">
                <th scope="row" className="py-2 pr-3 text-left font-normal">{l.rotulo}</th>
                <td className={`${td} font-semibold ${l.rotulo === 'Lucro por procedimento' ? cor(l.total) : ''}`}>{valor(l.dinheiro, l.total)}</td>
                {l.vans.map((v, i) => (
                  <td key={vans[i].van_id} className={`${td} ${l.rotulo === 'Lucro por procedimento' ? cor(v) : ''}`}>{valor(l.dinheiro, v)}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="text-sm text-suave">Procedimento = pet atendido. Dia perdido = dia útil passado sem atendimento na van.</p>
      <ComoCalcula>
        Dias trabalhados do total = dias com atendimento finalizado de todas as vans ÷ vans ativas ({p.indicadores.total.dias_van} ÷{' '}
        {p.indicadores.total.vans_ativas}). Procedimento = pet atendido. Custo = despesas, prestadores, rateio, impostos e reservas. Dia
        perdido = dia útil já passado sem atendimento finalizado da van.
      </ComoCalcula>

      <div>
        <h3 className="font-titulo font-bold text-xl uppercase mb-2">Despesas</h3>
        {/* U108: o resumo de todas as saídas (prestadores, contas, cartão, caixa, impostos) fica em Relatórios › Resultados */}
        <p>
          Para onde foi o dinheiro do mês, com prestadores, contas, cartão e caixa das vans juntos:{' '}
          <Link to={`/admin/relatorios?aba=resultados&mes=${mes.slice(0, 7)}`} className="font-semibold underline">ver Despesas do mês</Link>.
        </p>
        {p.fornecedores.length > 0 && (
          <>
            <h4 className="font-semibold mt-3 mb-1">Fornecedores com mais gasto</h4>
            <ol className="text-sm list-decimal pl-5">
              {p.fornecedores.map((f) => <li key={f.fornecedor}>{f.fornecedor}: <strong>{formatarReais(f.valor)}</strong></li>)}
            </ol>
          </>
        )}
      </div>

      <div>
        <div className="flex flex-wrap items-end justify-between gap-2 mb-2">
          <h3 className="font-titulo font-bold text-xl uppercase">
            Histórico: {mesCurto(p.historico.meses[0].mes)} a {mesCurto(p.historico.meses[p.historico.meses.length - 1].mes)}
          </h3>
          <div className="w-56">
            <ListaBusca rotulo="Período do histórico" opcoes={PERIODOS} valor={String(meses)}
              onChange={(v) => v && setMeses(Number(v))} />
          </div>
        </div>
        <div className="overflow-x-auto rolagem">
          <table className="w-full text-sm" aria-label="Histórico de 12 meses">
            <thead>
              <tr className="text-left border-b border-borda">
                <th className={`py-2 pr-3 ${fixa}`}>Item</th>
                {p.historico.meses.map((m) => <th key={m.mes} className={th}>{mesCurto(m.mes)}</th>)}
                <th className={th}>Média</th>
              </tr>
            </thead>
            <tbody>
              {linhasHistorico(p).map((l) => (
                <tr key={l.rotulo} className="border-b border-borda">
                  <th scope="row" className={`py-2 pr-3 text-left font-normal whitespace-nowrap ${fixa}`}>{l.rotulo}</th>
                  {l.valores.map((v, i) => <td key={p.historico.meses[i].mes} className={td}>{valor(l.dinheiro, v)}</td>)}
                  <td className={`${td} font-semibold`}>{valor(l.dinheiro, l.media)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="text-sm text-suave mt-1">
          Começa em dezembro de 2026, quando o sistema começou, e já mostra os meses seguintes (em branco até chegarem).
          Depois que o período inteiro passar, ele anda junto com o mês escolhido no topo. Média dos meses com movimento{p.historico.media ? ` (${p.historico.media.meses})` : ''}. Retirada e Capital Pet entram
          quando a retirada do sócio for registrada.
        </p>
      </div>
    </section>
  )
}
