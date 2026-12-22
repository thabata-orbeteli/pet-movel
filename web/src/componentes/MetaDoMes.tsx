import { useState } from 'react'
import BotaoPlanilha from './BotaoPlanilha'
import Botao from './Botao'
import CampoDinheiro from './CampoDinheiro'
import { useCarregar } from './Carregavel'
import { carregarMeta, salvarMeta } from '../dados/meta'
import { rotuloMes } from '../lib/fechamento'
import { formatarReais } from '../lib/formatos'
import { abasMeta, contaMeta, rotuloDia, textoCusto, textoRetirada, type MetaMes } from '../lib/meta'
import ComoCalcula from './ComoCalcula'

const reais = (v: number | null) => (v == null ? '—' : formatarReais(v))
const cor = (v: number | null) => (v == null || v === 0 ? '' : v > 0 ? 'text-verde' : 'text-erro')

function Formulario({ m, onSalvo }: { m: MetaMes; onSalvo: () => void }) {
  const [custo, setCusto] = useState(m.custo_digitado)
  const [retirada, setRetirada] = useState(m.retirada_prevista)
  const [meta, setMeta] = useState(m.meta_digitada)
  const [erro, setErro] = useState<string | null>(null)
  const [salvando, setSalvando] = useState(false)
  const salvar = async () => {
    setSalvando(true)
    setErro(null)
    try {
      await salvarMeta(m.mes, { custo_dia_util: custo, retirada_prevista: retirada, meta_digitada: meta || null })
      onSalvo()
    } catch (e) {
      setErro((e as Error).message)
    } finally {
      setSalvando(false)
    }
  }
  return (
    <div className="flex flex-col gap-3">
      <div className="grid gap-3 sm:grid-cols-3">
        <div>
          <CampoDinheiro rotulo="Custo por dia útil" valor={custo} onChange={setCusto} />
          <p className="text-sm text-suave mt-1">{textoCusto(m)}</p>
        </div>
        <div>
          <CampoDinheiro rotulo="Retirada prevista do sócio" valor={retirada} onChange={setRetirada} />
          <p className="text-sm text-suave mt-1">{textoRetirada(m)}</p>
        </div>
        <div>
          <CampoDinheiro rotulo="Meta própria (opcional)" valor={meta} onChange={setMeta} />
          <p className="text-sm text-suave mt-1">Calculada: {reais(m.meta_calculada)}. Vazio = usar a calculada.</p>
        </div>
      </div>
      {contaMeta(m) && <p className="text-sm">Meta calculada: {contaMeta(m)}</p>}
      {erro && <p role="alert" className="text-erro font-semibold">{erro}</p>}
      {/* Tata 20/12: Salvar à direita */}
      <Botao className="self-end" onClick={salvar} disabled={salvando}>{salvando ? 'Salvando…' : 'Salvar meta'}</Botao>
    </div>
  )
}

/** Aba "Previsão" › Meta do mês e acompanhamento (U25). */
export default function MetaDoMes({ mes }: { mes: string }) {
  const { dados, erro, recarregar } = useCarregar(() => carregarMeta(mes), mes)
  const m = dados?.mes === mes ? dados : null
  if (erro) return <p role="alert" className="text-erro font-semibold">{erro}</p>
  if (!m) return <p>Carregando…</p>
  const a = m.acumulado
  return (
    <section aria-labelledby="sec-meta" className="bg-white rounded-2xl border border-borda p-4 flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="sec-meta" className="font-titulo font-bold text-2xl uppercase">Meta do mês</h2>
        <BotaoPlanilha relatorio="Relatório Meta do mês" mes={rotuloMes(mes)} abas={() => abasMeta(m)} />
      </div>
      <Formulario key={`${m.mes}-${m.custo_digitado}-${m.retirada_prevista}-${m.meta_digitada}`} m={m} onSalvo={recarregar} />
      <dl className="grid gap-3 grid-cols-2 sm:grid-cols-4">
        {([
          ['Meta do mês', reais(m.meta)],
          ['Dias úteis', m.dias_uteis.toLocaleString('pt-BR')],
          ['Meta por dia', reais(m.meta_dia)],
          [`Meta por van (${m.vans_ativas} ${m.vans_ativas === 1 ? 'ativa' : 'ativas'})`, reais(m.meta_van)],
          ['Faturado até hoje', reais(a.faturado)],
          ['Meta até hoje', reais(a.meta_ate_hoje)],
          ['Diferença', reais(a.diferenca)],
          ['Projeção do fim do mês', reais(a.projecao)],
        ] as const).map(([t, v]) => (
          <div key={t} className="rounded-xl bg-fundo p-3">
            <dt className="text-sm text-suave">{t}</dt>
            <dd className={`text-xl font-bold ${t === 'Diferença' ? cor(a.diferenca) : ''}`}>{v}</dd>
          </div>
        ))}
      </dl>
      <div className="overflow-x-auto rolagem">
        <table className="w-full text-sm" aria-label="Faturado × meta por dia e por van">
          <thead>
            <tr className="text-left border-b border-borda">
              <th className="py-2 pr-2">Dia</th>
              {m.vans.map((v) => <th key={v.van_id} className="py-2 pr-2 text-right">{v.nome}</th>)}
              <th className="py-2 pr-2 text-right">Total</th>
              <th className="py-2 pr-2 text-right">Meta do dia</th>
              <th className="py-2 pr-2 text-right">Diferença</th>
            </tr>
          </thead>
          <tbody>
            {m.dias.map((d) => (
              <tr key={d.data} className={`border-b border-borda ${d.util ? '' : 'bg-fundo text-suave'}`}>
                <th scope="row" className="py-2 pr-2 text-left whitespace-nowrap font-normal">
                  {rotuloDia(d.data)}{d.feriado ? ` · ${d.feriado}` : ''}{d.meio_expediente ? ' · meio expediente' : ''}
                </th>
                {d.vans.map((c) => (
                  <td key={c.van_id} className="py-2 pr-2 text-right whitespace-nowrap">
                    {formatarReais(c.faturado)}
                    {c.meta != null && <span className={`block text-xs ${cor(c.diferenca)}`}>{formatarReais(c.diferenca)}</span>}
                  </td>
                ))}
                <td className="py-2 pr-2 text-right font-semibold whitespace-nowrap">{formatarReais(d.faturado)}</td>
                <td className="py-2 pr-2 text-right whitespace-nowrap">{d.util ? reais(d.meta) : 'sem meta'}</td>
                <td className={`py-2 pr-2 text-right whitespace-nowrap ${cor(d.diferenca)}`}>
                  {d.util ? reais(d.meta == null ? null : d.diferenca) : d.faturado > 0 ? `${formatarReais(d.faturado)} a mais` : '—'}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="text-sm text-suave">Meta por dia útil (sem feriados e folgas). Projeção = média dos dias já passados × dias úteis do mês.</p>
      <ComoCalcula>
        Dias úteis: os dias de trabalho da empresa (Configurações › Empresa), menos feriados nacionais e estaduais e folgas da empresa; meio expediente conta meio dia, com metade da meta. Faturado = atendimentos finalizados. Dia
        sem trabalho e feriado não têm meta: o que entrar é a mais. Projeção = faturado dos dias úteis já passados ÷ esses dias × dias úteis do
        mês. Meta por van = meta do dia ÷ vans ativas.
      </ComoCalcula>
    </section>
  )
}
