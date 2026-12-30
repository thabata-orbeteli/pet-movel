import { carregarResultado, type Relatorios } from '../dados/relatorios'
import { oResponsavel } from '../lib/empresa'
import { rotuloMes, somarMeses } from '../lib/fechamento'
import { formatarReais } from '../lib/formatos'
import { abasResultado, entrouSaiuSobrou, linhasResultado, variacao } from '../lib/relatorios'
import { useCarregar } from './Carregavel'
import ComoCalcula from './ComoCalcula'
import Secao from './SecaoRelatorio'

/**
 * Resultado do mês (U86): junta "Resultado por van" e o faturamento/custo dos Indicadores numa tabela só:
 * entrou, saiu por grupo e sobrou, no total e por van. As contas são as mesmas (resultado_mes e retirada_mes_resumo).
 */
export default function ResultadoDoMes({ mes, r, ret }: { mes: string; r: Relatorios['resultado']; ret?: Relatorios['retirada'] }) {
  const anterior = somarMeses(mes, -1)
  // só para comparar os números do alto; se falhar, a tabela aparece igual, "sem comparação"
  const { dados } = useCarregar(async () => ({ mes, r: await carregarResultado(anterior) }), mes)
  const agora = entrouSaiuSobrou(r.total)
  const antes = dados?.mes === mes && dados.r && dados.r.vans.some((v) => v.faturamento || v.despesas_van || v.prestadores) ? entrouSaiuSobrou(dados.r.total) : null
  const c = ret?.confirmada
  const td = 'py-2 pr-3 text-right whitespace-nowrap'
  return (
    <Secao titulo="Resultado do mês" planilha={{ mes: rotuloMes(mes), abas: () => abasResultado(r, ret) }}>
      <ul className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        {([['Entrou', agora.entrou, antes?.entrou], ['Saiu', agora.saiu, antes?.saiu], ['Sobrou', agora.sobrou, antes?.sobrou]] as const).map(([rotulo, a, b]) => {
          const v = variacao(a, b ?? null)
          return (
            <li key={rotulo} aria-label={rotulo} className="rounded-xl border border-borda p-3 flex flex-col gap-1">
              <span className="text-sm text-suave">{rotulo}</span>
              <span className={`text-2xl font-bold ${rotulo === 'Sobrou' && a < 0 ? 'text-erro' : ''}`}>{formatarReais(a)}</span>
              <span className="text-sm text-suave">{v ? `${v.texto} vs ${rotuloMes(anterior).split(' ')[0]}` : 'sem comparação'}</span>
            </li>
          )
        })}
      </ul>
      <div className="overflow-x-auto rolagem">
        <table className="w-full text-sm" aria-label="Resultado do mês">
          <thead>
            <tr className="text-left border-b border-borda">
              <th className="py-2 pr-3"><span className="sr-only">Item</span></th>
              <th className={td}>Total</th>
              {r.vans.map((v) => <th key={v.van_id} className={td}>{v.nome}</th>)}
            </tr>
          </thead>
          <tbody>
            {linhasResultado(r, ret).map((l) => (
              <tr key={l.rotulo} className={`border-b border-borda ${l.soma ? 'font-bold bg-fundo' : ''}`}>
                <th scope="row" className={`py-2 pr-3 text-left ${l.soma ? '' : 'font-normal pl-4'}`}>{l.rotulo}</th>
                {[l.total, ...l.vans].map((v, i) => (
                  <td key={i === 0 ? 'total' : r.vans[i - 1].van_id} className={`${td} ${v < 0 ? 'text-erro' : ''}`}>
                    {l.dinheiro ? (v === 0 ? '—' : formatarReais(v)) : v.toLocaleString('pt-BR')}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="text-sm text-suave">Pelos serviços feitos no mês, pagos ou não. O dinheiro que entrou e saiu da conta fica em Entradas e saídas, abaixo.</p>
      <ComoCalcula>
        Sobrou = o que fica da van depois de todas as despesas (é o que fica para {oResponsavel()}). Margem da van = faturamento −
        despesas da van − prestadores. Sobrou = margem + receitas − rateio das despesas divididas − impostos (DAS, pelo faturamento
        do mês anterior) − reserva de férias. Prestadores = valor total das semanas pagas com sábado no mês (diárias ou horas,
        comissões, G, extra e correções de ganho), na van onde o trabalho aconteceu; se ninguém trabalha no sábado, a semana
        conta no mês em que foi marcada como paga; os vales não entram (são adiantamento).
        {c ? ' Com a retirada do mês confirmada (Financeiro › Retirada dos sócios), ela aparece dividida pelas vans de acordo com o resultado de cada uma (van com resultado zero ou negativo não paga parte); "Fica na empresa" = sobrou − retirada (Capital Pet).' : ' Quando a retirada do mês for confirmada (Financeiro › Metas e previsão), aparecem a parte de cada van e o que fica na empresa.'}
      </ComoCalcula>
    </Secao>
  )
}
