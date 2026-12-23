import { useSearchParams } from 'react-router'
import RetiradaSocio from '../componentes/RetiradaSocio'
import SeletorMes from '../componentes/SeletorMes'
import { inicioMes, rotuloMes } from '../lib/fechamento'
import { hojeSP } from '../lib/van'

/** Financeiro › Retirada dos sócios (Tata 23/12): lançar é do Financeiro; saiu de Metas e previsão. */
export default function RetiradaSocios() {
  const [params, setParams] = useSearchParams()
  const pedido = params.get('mes') ?? ''
  const mes = /^\d{4}-\d{2}$/.test(pedido) ? `${pedido}-01` : inicioMes(hojeSP())
  return (
    <main className="p-4 flex flex-col gap-4 max-w-6xl">
      <div className="flex flex-wrap items-end gap-4 justify-between">
        <h1 className="font-titulo font-bold text-3xl uppercase">Retirada dos sócios · {rotuloMes(mes)}</h1>
        <SeletorMes mes={mes} onTrocar={(m) => setParams({ mes: m.slice(0, 7) })} />
      </div>
      <RetiradaSocio mes={mes} />
    </main>
  )
}
