import { Link } from 'react-router'
import { useCarregar } from './Carregavel'
import { carregarMeta } from '../dados/meta'
import { inicioMes } from '../lib/fechamento'
import { formatarReais } from '../lib/formatos'
import { linhasOntem } from '../lib/meta'
import { somarDiasData } from '../lib/pontoAdmin'
import { hojeSP } from '../lib/van'

/** Planejamento (só administrador): "Ontem: faturado × meta" por van (U25). Erro ao carregar não atrapalha o dia. */
export default function CartaoOntemMeta() {
  const ontem = somarDiasData(hojeSP(), -1)
  const { dados } = useCarregar(() => carregarMeta(inicioMes(ontem)).catch(() => null), ontem)
  const dia = dados ? linhasOntem(dados, ontem) : null
  if (!dados || !dia) return null
  return (
    <section aria-label="Ontem: faturado × meta" className="mx-4 sm:mx-6 mt-2 rounded-xl border border-borda bg-white px-3 py-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm">
      <span className="font-bold">Ontem: faturado × meta</span>
      {dia.linhas.map((l) => (
        <span key={l.van}>
          {l.van}: <strong>{formatarReais(l.faturado)}</strong>
          {l.meta != null ? (
            <> × {formatarReais(l.meta)} <span className={l.diferenca >= 0 ? 'text-[#165D3A]' : 'text-erro'}>({l.diferenca >= 0 ? '+' : ''}{formatarReais(l.diferenca)})</span></>
          ) : dia.util ? ' · sem meta' : l.faturado > 0 ? ' · a mais (dia sem meta)' : ''}
        </span>
      ))}
      {dados.meta == null && dia.util && (
        <Link to={`/admin/relatorios?mes=${ontem.slice(0, 7)}&aba=previsao`} className="font-semibold">Definir a meta</Link>
      )}
    </section>
  )
}
