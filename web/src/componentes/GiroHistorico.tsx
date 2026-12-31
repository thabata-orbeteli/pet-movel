import BotaoPlanilha from './BotaoPlanilha'
import { useCarregar } from './Carregavel'
import { carregarHistoricoGiro, type MesGiro } from '../dados/giro'
import { rotuloMes } from '../lib/fechamento'
import { formatarReais } from '../lib/formatos'
import { INICIO_HISTORICO, mesCurto } from '../lib/indicadores'
import type { Aba, Celula } from '../lib/planilha'

const reais = (v: number | null) => (v == null ? '—' : formatarReais(v))
const cor = (v: number | null) => (v == null || v === 0 ? '' : v > 0 ? 'text-verde' : 'text-erro')
const r = (v: number | null): Celula => (v == null ? null : { reais: v })
const conta = (m: MesGiro) => (m.saldo_conta == null ? null : m.saldo_conta + m.caixa_vans + (m.dinheiro_socio ?? 0))

/**
 * Histórico do giro (Tata 20/12): o giro de cada mês desde dezembro/2026 até o mês escolhido, do mais novo ao mais antigo.
 * Nada fica congelado: cada mês é recalculado pelas datas, e o que fica gravado é o saldo da conta de cada mês.
 */
export default function GiroHistorico({ mes }: { mes: string }) {
  const antes = mes < INICIO_HISTORICO
  const { dados, erro } = useCarregar(() => (antes ? Promise.resolve([]) : carregarHistoricoGiro(INICIO_HISTORICO, mes)), mes)
  // o primeiro mês não tem com o que comparar: novembro/2026 está pela metade no app (Tata 31/12)
  const meses = dados?.map((m) => (m.mes === INICIO_HISTORICO ? { ...m, variacao: null } : m)) ?? null
  const lista = meses ? [...meses].reverse() : null

  return (
    <section aria-labelledby="sec-giro-historico" className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 id="sec-giro-historico" className="font-titulo font-bold text-xl uppercase">Histórico do giro</h3>
        {lista && lista.length > 0 && <BotaoPlanilha relatorio="Histórico do giro" mes={rotuloMes(mes)} abas={() => abasGiro(meses ?? [])} />}
      </div>
      {erro && <p role="alert" className="text-erro font-semibold">{erro}</p>}
      {!erro && !lista && <p>Carregando…</p>}
      {antes && <p>O histórico começa em dezembro de 2026.</p>}
      {lista && lista.length > 0 && <p className="text-lg">{comparacao(lista[0], lista[1])}</p>}
      {lista && lista.length > 0 && (
        <div className="overflow-x-auto rolagem">
          <table className="w-full text-sm" aria-label="Histórico do giro">
            <thead>
              <tr className="text-left border-b border-borda">
                <th className="py-2 pr-3">Mês</th>
                <th className="py-2 pr-3 text-right">Giro</th>
                <th className="py-2 pr-3 text-right whitespace-nowrap">Contra o anterior</th>
                <th className="py-2 pr-3 text-right whitespace-nowrap">Conta + dinheiro</th>
                <th className="py-2 pr-3 text-right whitespace-nowrap">A receber</th>
                <th className="py-2 pr-3 text-right whitespace-nowrap">A pagar</th>
              </tr>
            </thead>
            <tbody>
              {lista.map((m) => (
                <tr key={m.mes} className="border-b border-borda">
                  <th scope="row" className="py-2 pr-3 text-left font-normal whitespace-nowrap">
                    {mesCurto(m.mes)}{!m.mes_terminou && <span className="block text-suave"> (em andamento)</span>}
                  </th>
                  <td className={`py-2 pr-3 text-right whitespace-nowrap font-semibold ${cor(m.giro)}`}>{reais(m.giro)}</td>
                  <td className={`py-2 pr-3 text-right whitespace-nowrap ${cor(m.variacao)}`}>
                    {m.variacao == null ? '—' : `${m.variacao > 0 ? '+' : ''}${formatarReais(m.variacao)}`}
                  </td>
                  <td className="py-2 pr-3 text-right whitespace-nowrap">{m.saldo_conta == null ? 'saldo não digitado' : reais(conta(m))}</td>
                  <td className="py-2 pr-3 text-right whitespace-nowrap">{reais(m.a_receber)}</td>
                  <td className="py-2 pr-3 text-right whitespace-nowrap">{reais(m.a_pagar.total)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <p className="text-sm text-suave">
        O giro não fica congelado: cada mês é refeito pelas datas, então se alguém lançar ou corrigir algo de um mês passado, o giro
        daquele mês muda. O que fica gravado é o saldo da conta de cada mês (ou o extrato do banco, quando foi importado).
      </p>
    </section>
  )
}

/** O mês escolhido contra o anterior, em uma frase (Tata 31/12: saiu do quadro do mês e veio para cá). */
function comparacao(m: MesGiro, anterior?: MesGiro): string {
  if (!anterior) return 'A comparação entre os meses começa em janeiro de 2027.'
  const [mes, ant] = [rotuloMes(m.mes).split(' ')[0], rotuloMes(anterior.mes).split(' ')[0]]
  if (m.variacao == null) return `Falta o saldo da conta de ${m.saldo_conta == null ? mes : ant} para comparar ${mes} com ${ant}.`
  if (m.variacao === 0) return `Em ${mes}, a empresa ficou igual a ${ant}.`
  return `Em ${mes}, a empresa ${m.variacao > 0 ? 'cresceu' : 'diminuiu'} ${formatarReais(Math.abs(m.variacao))} contra ${ant}.`
}

/** Planilha: um mês por linha, com todas as partes do giro. */
export function abasGiro(meses: MesGiro[]): Aba[] {
  return [{
    nome: 'Histórico do giro',
    colunas: ['Mês', 'Saldo da conta', 'Caixa das vans', 'Dinheiro com o sócio', 'A receber', 'Meses seguintes: Boleto', 'Meses seguintes: Cartão', 'Contas vencidas', 'Cartão vencido', 'Prestadores em aberto',
      'Multas em aberto', 'Reservas de férias', 'Crédito de clientes', 'Falta o sócio receber', 'Parceiro direto para o sócio', 'A pagar (total)', 'Giro', 'Contra o anterior'],
    linhas: meses.map((m) => [
      mesCurto(m.mes), r(m.saldo_conta), r(m.caixa_vans), r(m.dinheiro_socio ?? 0), r(m.a_receber), r(m.a_pagar.boleto_seguintes ?? 0), r(m.a_pagar.cartao_seguintes ?? 0), r(m.a_pagar.contas), r(m.a_pagar.cartao),
      r(m.a_pagar.prestadores), r(m.a_pagar.multas), r(m.a_pagar.reservas), r(m.a_pagar.credito_clientes),
      r((m.socios ?? []).reduce((t, s) => t + Math.max(s.falta, 0), 0)), r(m.parceiro_socio ?? 0), r(m.a_pagar.total),
      r(m.giro), r(m.variacao),
    ]),
  }]
}
