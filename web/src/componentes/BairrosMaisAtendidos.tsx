import { carregarPainelBanco } from '../dados/painel'
import { rotuloMes } from '../lib/fechamento'
import { useCarregar } from './Carregavel'
import Secao from './SecaoRelatorio'

/** Bairros mais atendidos (U86): saiu do Painel. */
export default function BairrosMaisAtendidos({ mes }: { mes: string }) {
  const { dados, erro } = useCarregar(() => carregarPainelBanco(mes), mes)
  const l = dados?.mes === mes ? dados.regioes : null
  return (
    <Secao titulo="Bairros mais atendidos" planilha={l?.length ? {
      mes: rotuloMes(mes),
      abas: () => [{ nome: 'Bairros', colunas: ['Bairro', 'Atendimentos', 'Pets'], linhas: l.map((r) => [r.bairro, r.atendimentos, r.pets]) }],
    } : undefined}>
      {erro && <p role="alert" className="text-erro font-semibold">{erro}</p>}
      {!l && !erro && <p>Carregando…</p>}
      {l?.length === 0 && <p className="text-suave">Nenhum atendimento neste mês.</p>}
      {!!l?.length && (
        <div className="overflow-x-auto rolagem">
          <table className="w-full max-w-xl text-sm" aria-label="Bairros mais atendidos">
            <thead>
              <tr className="text-left border-b border-borda">
                <th className="py-2 pr-3">Bairro</th>
                <th className="py-2 pr-3 text-right">Atendimentos</th>
                <th className="py-2 pr-3 text-right">Pets</th>
              </tr>
            </thead>
            <tbody>
              {l.map((r) => (
                <tr key={r.bairro} className="border-b border-borda">
                  <th scope="row" className="py-2 pr-3 text-left font-normal">{r.bairro}</th>
                  <td className="py-2 pr-3 text-right">{r.atendimentos}</td>
                  <td className="py-2 pr-3 text-right">{r.pets}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <p className="text-sm text-suave">Atendimentos finalizados no mês, pelo bairro do cliente.</p>
    </Secao>
  )
}
