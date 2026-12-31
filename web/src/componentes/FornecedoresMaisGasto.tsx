import { useCarregar } from './Carregavel'
import Secao from './SecaoRelatorio'
import { carregarIndicadores } from '../dados/indicadores'
import { formatarReais } from '../lib/formatos'

/** Relatórios › Dinheiro › Para onde foi: fornecedores com mais gasto no mês (saiu dos Indicadores em 23/12). Sem nenhum, não aparece. */
export default function FornecedoresMaisGasto({ mes }: { mes: string }) {
  const { dados, erro } = useCarregar(() => carregarIndicadores(mes, 3), mes)
  if (erro) return <p role="alert" className="text-erro font-semibold">{erro}</p>
  const lista = dados?.mes === mes ? dados.fornecedores : []
  if (lista.length === 0) return null
  const maior = Math.max(...lista.map((f) => f.valor))
  return (
    <Secao titulo="Fornecedores com mais gasto">
      <ul className="flex flex-col gap-3 text-sm">
        {lista.map((f) => (
          <li key={f.fornecedor} className="flex flex-col gap-1">
            <span className="flex justify-between gap-3"><span className="font-semibold">{f.fornecedor}</span><strong className="whitespace-nowrap">{formatarReais(f.valor)}</strong></span>
            <span aria-hidden="true" className="block h-1.5 rounded bg-neutro-fundo overflow-hidden">
              <span className="block h-full rounded-r bg-amarelo" style={{ width: `${maior > 0 ? Math.max(0, (f.valor / maior) * 100) : 0}%` }} />
            </span>
          </li>
        ))}
      </ul>
    </Secao>
  )
}
