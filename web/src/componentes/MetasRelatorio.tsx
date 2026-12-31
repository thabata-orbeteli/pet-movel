import { useSearchParams } from 'react-router'
import { Filtros } from './Abas'
import MetaDoMes from './MetaDoMes'
import PrevisaoProximoMes from './PrevisaoProximoMes'

const VER = [['andamento', 'Meta do mês'], ['proximo', 'Próximo mês']] as const
export type VerMetas = (typeof VER)[number][0]

/**
 * Relatórios › Metas (Tata 23/12: Relatórios é para olhar, Financeiro é para fazer; antes era Financeiro › Metas e
 * previsão). A Retirada dos sócios, que é lançamento, ficou no Financeiro. Giro foi para
 * Dinheiro e o Histórico para Resultado (Tata 31/12). /admin/metas vem para cá.
 */
export default function MetasRelatorio({ mes }: { mes: string }) {
  const [params, setParams] = useSearchParams()
  const ver: VerMetas = VER.find(([v]) => v === params.get('ver'))?.[0] ?? 'andamento'
  return (
    <>
      <Filtros rotulo="O que ver em Metas" opcoes={VER} atual={ver}
        onTrocar={(v) => setParams({ mes: mes.slice(0, 7), aba: 'metas', ver: v })} />
      {ver === 'andamento' && <MetaDoMes mes={mes} />}
      {ver === 'proximo' && <PrevisaoProximoMes mes={mes} />}
    </>
  )
}
