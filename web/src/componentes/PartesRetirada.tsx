import Botao from './Botao'
import CampoDinheiro from './CampoDinheiro'
import { formatarReais } from '../lib/formatos'
import { somarPartes, type ParteRetirada, type SaldoSocio, type SemanaLivre } from '../lib/retirada'

const ddmm = (d: string) => `${d.slice(8, 10)}/${d.slice(5, 7)}`

/** O que, dentro de uma retirada, é conta da empresa ou reserva (Tata 30/12). O resto é do sócio. */
export default function PartesRetirada({ s, semanas, total, partes, onChange }: {
  s: SaldoSocio; semanas: SemanaLivre[]; total: number | null; partes: ParteRetirada[]; onChange: (p: ParteRetirada[]) => void
}) {
  const contas = [
    // as que já estão nesta retirada continuam na lista, marcadas
    ...partes.filter((p) => p.lancamento_id).map((p) => ({ id: p.lancamento_id!, descricao: p.descricao, valor: p.valor ?? 0, extra: '' })),
    ...s.contas_empresa.filter((c) => c.situacao === 'falta' && !partes.some((p) => p.lancamento_id === c.id))
      .map((c) => ({ id: c.id, descricao: c.descricao, valor: c.valor, extra: [c.parcela, `vence ${ddmm(c.vencimento)}`].filter(Boolean).join(' · ') })),
  ].sort((a, b) => a.descricao.localeCompare(b.descricao))
  const daEmpresa = somarPartes(partes)
  const dele = total == null || Number.isNaN(total) ? null : Math.round((total - daEmpresa) * 100) / 100
  const trocar = (i: number, p: Partial<ParteRetirada>) => onChange(partes.map((x, k) => (k === i ? { ...x, ...p } : x)))
  const tirar = (i: number) => onChange(partes.filter((_, k) => k !== i))
  const semanasLivres = semanas.filter((w) => !partes.some((p) => p.semana_id === w.id))

  return (
    <fieldset className="w-full flex flex-col gap-2">
      <legend className="font-semibold">O que desta retirada é conta da empresa?</legend>
      {contas.map((c) => (
        <label key={c.id} className="flex items-center gap-2 min-h-11">
          <input type="checkbox" className="w-6 h-6" checked={partes.some((p) => p.lancamento_id === c.id)}
            onChange={(e) => onChange(e.target.checked
              ? [...partes, { tipo: 'conta', lancamento_id: c.id, descricao: c.descricao, valor: c.valor }]
              : partes.filter((p) => p.lancamento_id !== c.id))} />
          <span className="grow">{c.descricao}{c.extra && <span className="text-suave"> · {c.extra}</span>}</span>
          <span className="font-semibold whitespace-nowrap">{formatarReais(c.valor)}</span>
        </label>
      ))}
      {partes.map((p, i) => !p.lancamento_id && (
        <div key={i} className="flex flex-wrap items-end gap-2">
          {p.tipo === 'reserva' || p.semana_id ? (
            <span className="grow min-w-40 pb-3">{p.descricao}</span>
          ) : (
            <label className="flex flex-col gap-1 grow min-w-40"><span className="text-sm font-semibold">O que foi pago</span>
              <input className="campo" value={p.descricao} maxLength={200} onChange={(e) => trocar(i, { descricao: e.target.value })} />
            </label>
          )}
          <div className="w-36"><CampoDinheiro rotulo={p.tipo === 'reserva' ? 'Valor da reserva' : 'Valor pago'} valor={p.valor} onChange={(v) => trocar(i, { valor: v })} /></div>
          <Botao variante="discreto" type="button" onClick={() => tirar(i)} aria-label={`Tirar ${p.descricao || 'conta'}`}>Tirar</Botao>
        </div>
      ))}
      <div className="flex flex-wrap items-end gap-2">
        {semanasLivres.length > 0 && (
          <label className="flex flex-col gap-1"><span className="text-sm font-semibold">Pagamento de prestador</span>
            <select className="campo" value="" onChange={(e) => {
              const w = semanasLivres.find((x) => x.id === e.target.value)
              if (w) onChange([...partes, { tipo: 'conta', semana_id: w.id, descricao: `${w.nome} · semana de ${ddmm(w.semana)}`, valor: w.livre }])
            }}>
              <option value="">Escolher…</option>
              {semanasLivres.map((w) => <option key={w.id} value={w.id}>{w.nome} · {ddmm(w.semana)} · {formatarReais(w.livre)}</option>)}
            </select>
          </label>
        )}
        <Botao variante="secundario" type="button" onClick={() => onChange([...partes, { tipo: 'conta', descricao: '', valor: null }])}>+ Outra conta</Botao>
        {!partes.some((p) => p.tipo === 'reserva') && (
          <Botao variante="secundario" type="button"
            onClick={() => onChange([...partes, { tipo: 'reserva', descricao: 'Reserva para prestadores sem NF', valor: null }])}>+ Reserva para prestadores</Botao>
        )}
      </div>
      {partes.some((p) => p.tipo === 'conta' && !p.lancamento_id && !p.semana_id) && (
        <p className="text-sm text-suave">"Outra conta" não cria despesa: ela precisa estar lançada em Despesas ou no Pagamento semanal para contar nos relatórios.</p>
      )}
      <p className="font-semibold" role="status">
        Da empresa: {formatarReais(daEmpresa)}{dele != null && (dele < 0
          ? <span className="text-erro"> · passa {formatarReais(-dele)} do valor da retirada</span>
          : <> · Do sócio: {formatarReais(dele)}</>)}
      </p>
    </fieldset>
  )
}
