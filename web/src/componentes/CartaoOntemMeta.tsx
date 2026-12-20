import { Link } from 'react-router'
import { useCarregar } from './Carregavel'
import { carregarMeta } from '../dados/meta'
import { inicioMes } from '../lib/fechamento'
import { formatarReais } from '../lib/formatos'
import { linhasOntem } from '../lib/meta'
import { hojeSP } from '../lib/van'

/**
 * Agenda (só administrador): "faturado × meta" por van do DIA ABERTO na tela (U25; Thábata 15/12: era sempre
 * ontem). Faturado = finalizados (valor gravado); "a finalizar" = previsto dos que ainda não foram finalizados.
 * Erro ao carregar não atrapalha o dia.
 */
export default function CartaoOntemMeta({ dia, aFinalizar }: { dia: string; aFinalizar?: Map<string, number> }) {
  const { dados } = useCarregar(() => carregarMeta(inicioMes(dia)).catch(() => null), dia)
  const linhas = dados ? linhasOntem(dados, dia) : null
  if (!dados || !linhas) return null
  const hoje = hojeSP()
  const titulo = `${dia === hoje ? 'Hoje' : `${dia.slice(8, 10)}/${dia.slice(5, 7)}`}: faturado × meta`
  return (
    <section aria-label="Faturado × meta do dia" className="mx-4 sm:mx-6 mt-2 rounded-xl border border-borda bg-white px-3 py-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm">
      <span className="font-bold">{titulo}</span>
      {linhas.linhas.map((l) => {
        const falta = aFinalizar?.get(l.vanId) ?? 0
        return (
          <span key={l.vanId}>
            {l.van}: <strong>{formatarReais(l.faturado)}</strong>
            {l.meta != null ? (
              <> × {formatarReais(l.meta)} <span className={l.diferenca >= 0 ? 'text-verde' : 'text-erro'}>({l.diferenca >= 0 ? '+' : ''}{formatarReais(l.diferenca)})</span></>
            ) : linhas.util ? ' · sem meta' : l.faturado > 0 ? ' · a mais (dia sem meta)' : ''}
            {falta > 0 && <span className="text-suave"> · a finalizar {formatarReais(falta)}</span>}
          </span>
        )
      })}
      {dados.meta == null && linhas.util && (
        <Link to={`/admin/relatorios?mes=${dia.slice(0, 7)}&aba=andamento`} className="font-semibold">Definir a meta</Link>
      )}
    </section>
  )
}
