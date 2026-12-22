import { useSearchParams } from 'react-router'
import Abas from '../componentes/Abas'
import GiroEmpresa from '../componentes/GiroEmpresa'
import IndicadoresPrevisao from '../componentes/IndicadoresPrevisao'
import MetaDoMes from '../componentes/MetaDoMes'
import PrevisaoProximoMes from '../componentes/PrevisaoProximoMes'
import RetiradaSocio from '../componentes/RetiradaSocio'
import SeletorMes from '../componentes/SeletorMes'
import { inicioMes, rotuloMes } from '../lib/fechamento'
import { hojeSP } from '../lib/van'

const ABAS = [['andamento', 'Andamento do mês'], ['proximo', 'Próximo mês'], ['giro', 'Giro']] as const
type Aba = (typeof ABAS)[number][0]

/**
 * Financeiro › Metas e previsão (U87, Tata 22/12): junta "Andamento do mês" e "Próximo mês" (eram abas de Relatórios) e o
 * Giro (tinha tela própria). /admin/giro e /admin/relatorios?aba=andamento|proximo|previsao vêm para cá.
 */
export default function MetasPrevisao() {
  const [params, setParams] = useSearchParams()
  const pedido = params.get('mes') ?? ''
  const mes = /^\d{4}-\d{2}$/.test(pedido) ? `${pedido}-01` : inicioMes(hojeSP())
  const aba: Aba = ABAS.find(([a]) => a === params.get('aba'))?.[0] ?? 'andamento'
  const ir = (novo: { mes?: string; aba?: Aba }) => setParams({ aba: novo.aba ?? aba, mes: (novo.mes ?? mes).slice(0, 7) })
  return (
    <main className="p-4 flex flex-col gap-4 max-w-6xl">
      <div className="flex flex-wrap items-end gap-4 justify-between">
        <h1 className="font-titulo font-bold text-3xl uppercase">Metas e previsão · {rotuloMes(mes)}</h1>
        <SeletorMes mes={mes} onTrocar={(m) => ir({ mes: m })} />
      </div>
      <Abas rotulo="Abas de Metas e previsão" abas={ABAS} atual={aba} onTrocar={(a) => ir({ aba: a })} />
      {aba === 'andamento' && (
        <>
          <MetaDoMes mes={mes} />
          <IndicadoresPrevisao mes={mes} />
          <RetiradaSocio mes={mes} />
        </>
      )}
      {aba === 'proximo' && <PrevisaoProximoMes mes={mes} />}
      {aba === 'giro' && <GiroEmpresa mes={mes} />}
    </main>
  )
}
