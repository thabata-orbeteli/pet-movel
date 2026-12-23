import { carregarMeta } from '../dados/meta'
import { inicioMes } from '../lib/fechamento'
import { formatarReais } from '../lib/formatos'
import { linhasOntem, type LinhaOntem } from '../lib/meta'
import { useCarregar } from './Carregavel'

export type MetaDoDia = { util: boolean; semMeta: boolean; porVan: Map<string, LinhaOntem> }

/**
 * Agenda (só administrador): "faturado × meta" do DIA ABERTO na tela (U25; Thábata 15/12). Erro ao carregar não
 * atrapalha o dia (null = nada aparece).
 */
export function useMetaDoDia(dia: string): MetaDoDia | null {
  const { dados } = useCarregar(() => carregarMeta(inicioMes(dia)).catch(() => null), dia)
  const linhas = dados ? linhasOntem(dados, dia) : null
  if (!dados || !linhas) return null
  return { util: linhas.util, semMeta: dados.meta == null, porVan: new Map(linhas.linhas.map((l) => [l.vanId, l])) }
}

/**
 * Faturado × meta dentro da coluna da van (Tata 23/12; antes era uma faixa com todas as vans). Faturado = finalizados
 * (valor gravado); "a finalizar" = previsto dos que ainda não foram finalizados.
 */
export default function MetaDaVan({ meta, vanId, aFinalizar = 0 }: { meta: MetaDoDia | null; vanId: string; aFinalizar?: number }) {
  const l = meta?.porVan.get(vanId)
  if (!meta || !l) return null
  const temMeta = l.meta != null && l.meta > 0
  const parte = temMeta ? Math.min(100, Math.max(0, (l.faturado / l.meta!) * 100)) : 0
  const bateu = temMeta && l.diferenca >= 0
  return (
    <div role="group" aria-label={`Faturado × meta · ${l.van}`} className="flex flex-col gap-1 text-sm"
      title={temMeta ? `${bateu ? 'Passou da meta em' : 'Falta para a meta:'} ${formatarReais(Math.abs(l.diferenca))}` : undefined}>
      <p className="flex flex-wrap justify-between gap-x-3">
        <span>
          <strong>{formatarReais(l.faturado)}</strong>
          <span className="text-suave">
            {l.meta != null ? ` de ${formatarReais(l.meta)}` : meta.util ? ' · sem meta' : l.faturado > 0 ? ' · a mais (dia sem meta)' : ''}
          </span>
        </span>
        {aFinalizar > 0 && <span className="text-suave">a finalizar {formatarReais(aFinalizar)}</span>}
      </p>
      {temMeta && (
        <span aria-hidden="true" className="block h-1.5 rounded-full bg-neutro-fundo overflow-hidden">
          <span className={`block h-full rounded-full ${bateu ? 'bg-verde' : 'bg-amarelo'}`} style={{ width: `${parte}%` }} />
        </span>
      )}
    </div>
  )
}
