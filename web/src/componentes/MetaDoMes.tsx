import { useState } from 'react'
import BotaoPlanilha from './BotaoPlanilha'
import Botao from './Botao'
import CampoDinheiro from './CampoDinheiro'
import { useCarregar } from './Carregavel'
import { carregarMeta, salvarMeta } from '../dados/meta'
import { rotuloMes } from '../lib/fechamento'
import { formatarReais } from '../lib/formatos'
import { abasMeta, contaMeta, ritmoMeta, rotuloDia, textoCusto, textoRetirada, type MetaMes } from '../lib/meta'
import { hojeSP } from '../lib/van'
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

const Barra = ({ parte, alta = false }: { parte: number; alta?: boolean }) => (
  <span aria-hidden="true" className={`block rounded bg-neutro-fundo overflow-hidden ${alta ? 'h-3' : 'h-2'}`}>
    <span className={`block h-full rounded-r ${parte >= 100 ? 'bg-verde' : 'bg-amarelo'}`} style={{ width: `${Math.min(100, Math.max(0, parte))}%` }} />
  </span>
)

/** Relatórios › Metas › Meta do mês (U25; Tata 23/12: primeiro quanto falta, o formulário abre em "Ajustar a meta"). */
export default function MetaDoMes({ mes }: { mes: string }) {
  const { dados, erro, recarregar } = useCarregar(() => carregarMeta(mes), mes)
  const [ajustar, setAjustar] = useState(false)
  const m = dados?.mes === mes ? dados : null
  if (erro) return <p role="alert" className="text-erro font-semibold">{erro}</p>
  if (!m) return <p>Carregando…</p>
  const a = m.acumulado
  const r = ritmoMeta(m, hojeSP())
  const parte = m.meta ? (a.faturado / m.meta) * 100 : 0
  const bateu = m.meta != null && a.faturado >= m.meta
  const vaiBater = m.meta != null && a.projecao != null && a.projecao >= m.meta
  const dias = (n: number) => `${n.toLocaleString('pt-BR')} ${n === 1 ? 'dia útil' : 'dias úteis'}`
  const formulario = ajustar || m.meta == null
  return (
    <section aria-labelledby="sec-meta" className="bg-white rounded-2xl border border-borda p-4 flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="sec-meta" className="font-titulo font-bold text-2xl uppercase">Meta do mês</h2>
        <div className="flex flex-wrap gap-2">
          {m.meta != null && <Botao variante="discreto" aria-expanded={ajustar} onClick={() => setAjustar(!ajustar)}>{ajustar ? 'Fechar o ajuste' : 'Ajustar a meta'}</Botao>}
          <BotaoPlanilha relatorio="Relatório Meta do mês" mes={rotuloMes(mes)} abas={() => abasMeta(m)} />
        </div>
      </div>
      {formulario && (
        <Formulario key={`${m.mes}-${m.custo_digitado}-${m.retirada_prevista}-${m.meta_digitada}`} m={m} onSalvo={() => { setAjustar(false); recarregar() }} />
      )}
      <div className="flex flex-col gap-2">
        <p className="flex flex-wrap items-baseline justify-between gap-x-4">
          <span>
            <strong className="text-3xl">{reais(a.faturado)}</strong>{' '}
            <span className="text-suave">{m.meta != null ? `de ${reais(m.meta)} · ${Math.round(parte)}%` : 'faturado · sem meta'}</span>
          </span>
          {m.meta != null && (bateu
            ? <span className="font-semibold text-verde">✓ Meta batida</span>
            : r?.diasRestantes === 0
              ? <span className="font-semibold text-erro">Faltaram {reais(r.falta)}</span>
              : a.projecao != null && (
                <span className={`font-semibold ${vaiBater ? 'text-verde' : 'text-erro'}`}>
                  {vaiBater ? '✓ ' : ''}No ritmo atual, fecha em {reais(a.projecao)}
                </span>
              ))}
        </p>
        {m.meta != null && <Barra parte={parte} alta />}
      </div>
      {r && !bateu && r.diasRestantes > 0 && (
        <dl className="grid gap-3 grid-cols-1 sm:grid-cols-3">
          {([
            ['Falta faturar', reais(r.falta), `em ${dias(r.diasRestantes)}, contando hoje`],
            ['Precisa por dia', reais(r.precisaPorDia), `as ${m.vans_ativas} vans juntas`],
            ['Média por dia até aqui', reais(r.mediaPorDia), r.mediaPorDia == null || r.precisaPorDia == null ? 'ainda sem dia útil passado'
              : r.mediaPorDia >= r.precisaPorDia ? 'dá para chegar na meta' : 'abaixo do que precisa'],
          ] as const).map(([t, v, x]) => (
            <div key={t} className="rounded-xl border border-borda p-3">
              <dt className="text-sm text-suave">{t}</dt>
              <dd className="text-2xl font-bold">{v}</dd>
              <dd className="text-sm text-suave">{x}</dd>
            </div>
          ))}
        </dl>
      )}
      <ul className="flex flex-col gap-3" aria-label="Faturado no mês por van">
        {m.vans.map((v) => {
          const fat = m.dias.reduce((t, d) => t + (d.vans.find((c) => c.van_id === v.van_id)?.faturado ?? 0), 0)
          const metaVan = m.meta != null && m.vans_ativas > 0 ? m.meta / m.vans_ativas : null
          return (
            <li key={v.van_id} className="flex flex-col gap-1">
              <span className="flex flex-wrap justify-between gap-x-3">
                <span className="font-semibold">{v.nome}</span>
                <span><strong>{reais(fat)}</strong>{metaVan != null && <span className="text-suave"> de {reais(metaVan)}</span>}</span>
              </span>
              {metaVan != null && <Barra parte={metaVan > 0 ? (fat / metaVan) * 100 : 0} />}
            </li>
          )
        })}
      </ul>
      <details>
        <summary className="cursor-pointer font-semibold min-h-11 inline-flex items-center">▸ Ver dia a dia</summary>
        <p className="text-sm text-suave mb-2">
          {dias(m.dias_uteis)} no mês · meta por dia {reais(m.meta_dia)} · por van {reais(m.meta_van)} · meta até hoje {reais(a.meta_ate_hoje)}
          {a.diferenca != null && <> · diferença <strong className={cor(a.diferenca)}>{reais(a.diferenca)}</strong></>}
        </p>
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
      </details>
      <p className="text-sm text-suave">Meta por dia útil (sem feriados e folgas). O ritmo é a média dos dias já passados × dias úteis do mês.</p>
      <ComoCalcula>
        Dias úteis: os dias de trabalho da empresa (Configurações › Empresa), menos feriados nacionais e estaduais e folgas da empresa; meio expediente conta meio dia, com metade da meta. Faturado = atendimentos finalizados. Dia
        sem trabalho e feriado não têm meta: o que entrar é a mais. Projeção = faturado dos dias úteis já passados ÷ esses dias × dias úteis do
        mês. Precisa por dia = o que faltava no começo de hoje ÷ dias úteis que restam. Meta por van = meta ÷ vans ativas.
      </ComoCalcula>
    </section>
  )
}
