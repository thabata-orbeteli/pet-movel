import { useCarregar } from './Carregavel'
import { carregarPrevisaoProximoMes } from '../dados/previsaoProximoMes'
import { rotuloMes, somarMeses } from '../lib/fechamento'
import { formatarReais } from '../lib/formatos'

const reais = (v: number | null) => (v == null ? '—' : formatarReais(v))
const cor = (v: number | null) => (v == null || v === 0 ? '' : v > 0 ? 'text-verde' : 'text-erro')
const dia = (d: string) => `${d.slice(8, 10)}/${d.slice(5, 7)}`
const ORIGEM = { despesa: 'Despesa', fatura: 'Fatura do cartão', conta_fixa: 'Conta fixa (prevista)', parcelas_cartao: 'Cartão (parcelas)' } as const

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
              ['Contas a pagar conhecidas', reais(p.contas_total), ''],
            ] as const).map(([t, v, k]) => (
              <div key={t} className="rounded-xl bg-fundo p-3">
                <dt className="text-sm text-suave">{t}</dt>
                <dd className={`text-xl font-bold ${k}`}>{v}</dd>
              </div>
            ))}
          </dl>
          <p className="text-lg">
            Sobra prevista (faturamento − contas): <strong className={cor(p.saldo)}>{reais(p.saldo)}</strong>
          </p>
          <p className="text-sm text-suave">
            Pela agenda: {f.atendimentos} atendimentos ({f.atendimentos_projetados} da agenda fixa).
            {f.sem_preco > 0 && <strong className="text-erro"> {f.sem_preco} {f.sem_preco === 1 ? 'serviço sem preço cadastrado entrou' : 'serviços sem preço cadastrado entraram'} como R$ 0,00.</strong>}
            {' '}Contas fixas entram pelo valor previsto. Fatura do cartão ainda não importada entra com a soma das parcelas já conhecidas.
          </p>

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
            <caption className="text-left font-semibold pb-1">Contas a pagar já conhecidas</caption>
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
                  <td className="py-2 pr-3">{ORIGEM[c.origem]}</td>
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
