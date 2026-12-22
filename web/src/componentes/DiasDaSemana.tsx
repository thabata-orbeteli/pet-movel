import { carregarIndicadores } from '../dados/indicadores'
import { carregarPainelBanco } from '../dados/painel'
import { rotuloMes } from '../lib/fechamento'
import { formatarReais } from '../lib/formatos'
import { abasDiasSemana, juntarDiasSemana } from '../lib/relatorios'
import { useCarregar } from './Carregavel'
import Secao from './SecaoRelatorio'

/** Dias da semana (U86): junta "Dias mais cheios" (saiu do Painel) e "Faturamento por dia da semana" (saiu dos Indicadores). */
export default function DiasDaSemana({ mes }: { mes: string }) {
  const { dados, erro } = useCarregar(async () => {
    const [i, p] = await Promise.all([carregarIndicadores(mes, 1), carregarPainelBanco(mes)])
    return { mes, linhas: juntarDiasSemana(p.semana, i.dia_semana) }
  }, mes)
  const l = dados?.mes === mes ? dados.linhas : null
  const td = 'py-2 pr-3 text-right whitespace-nowrap'
  return (
    <Secao titulo="Dias da semana" planilha={l?.length ? { mes: rotuloMes(mes), abas: () => abasDiasSemana(l) } : undefined}>
      {erro && <p role="alert" className="text-erro font-semibold">{erro}</p>}
      {!l && !erro && <p>Carregando…</p>}
      {l?.length === 0 && <p className="text-suave">Nenhum atendimento neste mês.</p>}
      {!!l?.length && (
        <div className="overflow-x-auto rolagem">
          <table className="w-full text-sm" aria-label="Dias da semana">
            <thead>
              <tr className="text-left border-b border-borda">
                <th className="py-2 pr-3">Dia</th>
                {['Pets', 'Dias com atendimento', 'Faturamento', 'Média por dia'].map((c) => <th key={c} className={td}>{c}</th>)}
              </tr>
            </thead>
            <tbody>
              {l.map((d) => (
                <tr key={d.dia} className="border-b border-borda">
                  <th scope="row" className="py-2 pr-3 text-left font-normal">{d.nome}</th>
                  <td className={td}>{d.pets}</td>
                  <td className={td}>{d.dias}</td>
                  <td className={td}>{formatarReais(d.faturamento)}</td>
                  <td className={`${td} font-semibold`}>{d.media === null ? '—' : formatarReais(d.media)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <p className="text-sm text-suave">Atendimentos finalizados no mês. Média por dia = faturamento ÷ dias com atendimento.</p>
    </Secao>
  )
}
