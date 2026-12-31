import { useCarregar } from './Carregavel'
import { carregarPrevisaoProximoMes, type ContaPrevista, type PrevisaoProximoMes as Previsao } from '../dados/previsaoProximoMes'
import { rotuloMes, somarMeses } from '../lib/fechamento'
import { formatarReais } from '../lib/formatos'

const reais = (v: number | null) => (v == null ? '—' : formatarReais(v))
const cor = (v: number | null) => (v == null || v === 0 ? '' : v > 0 ? 'text-verde' : 'text-erro')
const dia = (d: string) => `${d.slice(8, 10)}/${d.slice(5, 7)}`
const ORIGEM = { despesa: 'Despesa', fatura: 'Fatura do cartão', conta_fixa: 'Conta fixa', parcelas_cartao: 'Cartão (parcelas)' } as const

/** Total por origem, na ordem da tela (Tata 31/12: ver que cartão e contas fixas já estão no total). */
function partes(contas: ContaPrevista[]): [string, number][] {
  const soma = (f: (c: ContaPrevista) => boolean) => contas.filter(f).reduce((t, c) => t + Math.round(Number(c.valor) * 100), 0) / 100
  const cartao = (c: ContaPrevista) => c.origem === 'fatura' || c.origem === 'parcelas_cartao'
  return ([
    ['Lançadas', soma((c) => c.origem === 'despesa')],
    ['Contas fixas', soma((c) => c.origem === 'conta_fixa')],
    ['Cartão', soma(cartao)],
  ] as [string, number][]).filter(([, v]) => v !== 0)
}

/** As estimativas que descontam da sobra, com o nome da tela e de onde vem cada uma. */
const ESTIMATIVA = {
  prestadores: ['Prestadores', 'média das últimas 4 semanas'],
  das: ['Impostos (DAS)', 'pela proporção do último DAS lançado'],
  reservas: ['Reserva de férias', 'valor mensal cadastrado'],
  caixa_vans: ['Gastos do caixa das vans', 'média das últimas 4 semanas'],
} as const

/** De onde vem a meta: o valor digitado, ou custo por dia útil × dias úteis + retirada. */
function origemMeta(p: Previsao): string | null {
  if (p.meta == null) return null
  if (p.meta_digitada != null) return `valor digitado em "Ajustar a meta"${p.meta_calculada != null ? ` (a conta do sistema dá ${reais(p.meta_calculada)})` : ''}`
  if (p.custo_dia_util == null) return null
  const de = { digitado: 'digitado', media: 'média dos meses fechados', mes_anterior: 'o último digitado' }[p.custo_origem ?? 'digitado']
  return `custo por dia útil de ${reais(p.custo_dia_util)} (${de}) × ${String(p.dias_uteis).replace('.', ',')} dias úteis`
    + (p.retirada_usada ? ` + ${reais(p.retirada_usada)} de retirada dos sócios` : '')
}

/** Relatórios › Metas › Previsão do próximo mês (U29): `mes` é o mês escolhido na tela; a previsão é do seguinte. */
export default function PrevisaoProximoMes({ mes }: { mes: string }) {
  const alvo = somarMeses(mes, 1)
  const { dados, erro } = useCarregar(() => carregarPrevisaoProximoMes(alvo), alvo)
  const p = dados?.mes === alvo ? dados : null
  const f = p?.faturamento

  return (
    <section aria-labelledby="sec-proximo-mes" className="bg-white rounded-2xl border border-borda p-4 flex flex-col gap-4">
      <h2 id="sec-proximo-mes" className="font-titulo font-bold text-2xl uppercase">Previsão de {rotuloMes(alvo)}</h2>
      {erro && <p role="alert" className="text-erro font-semibold">{erro}</p>}
      {!erro && !p && <p>Carregando…</p>}
      {p && f && (
        <>
          <dl className="grid gap-3 grid-cols-2 sm:grid-cols-4">
            {([
              ['Faturamento esperado', reais(f.total), ''],
              ['Meta do mês', p.meta == null ? 'sem meta' : reais(p.meta), ''],
              ['Diferença para a meta', reais(p.diferenca_meta), cor(p.diferenca_meta)],
              ['Contas do mês', reais(p.contas_total), ''],
            ] as const).map(([t, v, k]) => (
              <div key={t} className="rounded-xl bg-fundo p-3">
                <dt className="text-sm text-suave">{t}</dt>
                <dd className={`text-xl font-bold ${k}`}>{v}</dd>
              </div>
            ))}
          </dl>
          <table className="w-full text-left">
            <caption className="text-left font-semibold pb-1">O que desconta do faturamento</caption>
            <tbody>
              {([['Contas do mês', 'cartão, contas fixas e as outras já lançadas', p.contas_total],
                ...(p.estimativas ?? []).map((e) => [ESTIMATIVA[e.tipo][0],
                  e.valor == null ? (e.tipo === 'das' ? 'lance um DAS para o app calcular' : 'ainda sem semana completa para calcular')
                    : `estimativa, ${ESTIMATIVA[e.tipo][1]}${e.percentual ? ` (${String(e.percentual).replace('.', ',')}%)` : ''}`, e.valor]),
              ] as [string, string, number | null][]).map(([t, x, v]) => (
                <tr key={t} className="border-b border-borda">
                  <td className="py-2 pr-3">{t}<span className="block text-sm text-suave">{x}</span></td>
                  <td className={`py-2 pr-3 text-right whitespace-nowrap ${v == null ? 'text-erro font-semibold' : ''}`}>{v == null ? 'falta' : reais(v)}</td>
                </tr>
              ))}
              <tr className="font-bold">
                <td className="py-2 pr-3">Total</td>
                <td className="py-2 pr-3 text-right whitespace-nowrap">{reais(f.total - p.saldo)}</td>
              </tr>
            </tbody>
          </table>
          <p className="text-lg">
            Sobra prevista (faturamento − despesas): <strong className={cor(p.saldo)}>{reais(p.saldo)}</strong>
          </p>
          <p className="text-sm text-suave">A retirada dos sócios não está descontada: ela sai desta sobra.</p>
          {p.sem_cartao && <p role="alert" className="text-erro font-semibold">Não deu para ler as parcelas do cartão: o total está sem elas. Recarregue a tela.</p>}
          {origemMeta(p) && <p className="text-sm text-suave"><strong>Meta:</strong> {origemMeta(p)}.</p>}
          <p className="text-sm text-suave">
            <strong>Faturamento esperado:</strong> {f.atendimentos} atendimentos na Agenda do mês{f.atendimentos_fixos != null && ` (${f.atendimentos_fixos} da agenda fixa)`} × o preço de cada serviço. Mensal sem dia marcado ainda não entra.
            {f.sem_preco > 0 && <strong className="text-erro"> {f.sem_preco} {f.sem_preco === 1 ? 'serviço sem preço cadastrado entrou' : 'serviços sem preço cadastrado entraram'} como R$ 0,00.</strong>}
          </p>
          {p.contas.length > 0 && (
            <p className="text-sm text-suave"><strong>Contas do mês:</strong>{' '}
              {partes(p.contas).map(([t, v]) => `${t} ${reais(v)}`).join(' · ')}. Do cartão entram as parcelas já conhecidas, até a fatura do mês ser importada.</p>
          )}

          <table className="w-full text-left">
            <caption className="text-left font-semibold pb-1">Faturamento esperado por van</caption>
            <thead><tr className="border-b border-borda"><th className="py-2 pr-3">Van</th><th className="py-2 pr-3 text-right">Atendimentos</th><th className="py-2 pr-3 text-right">Faturamento</th></tr></thead>
            <tbody>
              {f.vans.map((v) => (
                <tr key={v.van_id} className="border-b border-borda">
                  <td className="py-2 pr-3">{v.nome}</td>
                  <td className="py-2 pr-3 text-right">{v.atendimentos}</td>
                  <td className="py-2 pr-3 text-right">{reais(v.faturamento)}</td>
                </tr>
              ))}
            </tbody>
          </table>

          <div className="rolagem"><table className="w-full text-left">
            <caption className="text-left font-semibold pb-1">Contas do mês já conhecidas</caption>
            <thead><tr className="border-b border-borda"><th className="py-2 pr-3">Vence</th><th className="py-2 pr-3">Conta</th><th className="py-2 pr-3">Tipo</th><th className="py-2 pr-3 text-right">Valor</th></tr></thead>
            <tbody>
              {p.contas.length === 0 && <tr><td colSpan={4} className="py-2 text-suave">Nenhuma conta a pagar conhecida neste mês.</td></tr>}
              {p.contas.map((c, i) => (
                <tr key={i} className="border-b border-borda">
                  <td className="py-2 pr-3">{dia(c.vencimento)}</td>
                  <td className="py-2 pr-3">
                    {c.parcelas ? (
                      <details>
                        <summary className="cursor-pointer">{c.descricao}</summary>
                        <ul className="text-sm text-suave pl-4">
                          {c.parcelas.map((x, k) => <li key={k}>{x.descricao} · parcela {x.parcela} · {reais(x.valor)}</li>)}
                        </ul>
                      </details>
                    ) : <>{c.descricao}{c.fornecedor ? ` · ${c.fornecedor}` : ''}</>}
                  </td>
                  <td className="py-2 pr-3">{ORIGEM[c.origem]}{c.origem === 'conta_fixa' && c.previsto ? ' (prevista)' : ''}{c.pago ? ' · paga' : ''}</td>
                  <td className="py-2 pr-3 text-right">{reais(c.valor)}</td>
                </tr>
              ))}
            </tbody>
          </table></div>
        </>
      )}
    </section>
  )
}
