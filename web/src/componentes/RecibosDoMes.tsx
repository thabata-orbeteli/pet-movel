import BotaoRecibo from './BotaoRecibo'
import { useCarregar } from './Carregavel'
import { carregarRetirada } from '../dados/retirada'

/** Recibos de distribuição de lucros do mês, para mandar junto ao contador (U34). */
export default function RecibosDoMes({ mes }: { mes: string }) {
  const { dados } = useCarregar(() => carregarRetirada(mes), mes)
  const socios = dados?.mes === mes ? dados.socios.filter((s) => s.confirmada && s.confirmada.distribuicao > 0) : []
  if (!socios.length) return null
  return (
    <div className="flex flex-wrap gap-3" aria-label="Recibos de distribuição de lucros">
      {socios.map((s) => <BotaoRecibo key={s.socio_id} mes={mes} socioId={s.socio_id} nome={s.nome} />)}
    </div>
  )
}
