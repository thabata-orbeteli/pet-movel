import { useSearchParams } from 'react-router'
import GiroEmpresa from '../componentes/GiroEmpresa'
import { inicioMes, rotuloMes } from '../lib/fechamento'
import { hojeSP } from '../lib/van'

/**
 * Financeiro › Giro (Tata 20/12): o giro da empresa saiu da aba Previsão dos Relatórios e ganhou tela própria no
 * Financeiro, junto de Fechamento e Despesas (é a foto do dinheiro: saldo, a receber e a pagar).
 */
export default function Giro() {
  const [params, setParams] = useSearchParams()
  const pedido = params.get('mes') ?? ''
  const mes = /^\d{4}-\d{2}$/.test(pedido) ? `${pedido}-01` : inicioMes(hojeSP())
  return (
    <main className="p-4 flex flex-col gap-4 max-w-6xl">
      <div className="flex flex-wrap items-end gap-4 justify-between">
        <h1 className="font-titulo font-bold text-3xl uppercase">Giro de {rotuloMes(mes)}</h1>
        <label className="flex flex-col gap-1">
          <span className="text-sm font-semibold">Mês</span>
          <input type="month" className="campo" value={mes.slice(0, 7)}
            onChange={(e) => { if (e.target.value) setParams({ mes: e.target.value }) }} />
        </label>
      </div>
      <GiroEmpresa mes={mes} />
    </main>
  )
}
