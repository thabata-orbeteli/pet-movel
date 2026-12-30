import Botao from './Botao'
import CampoDinheiro from './CampoDinheiro'
import { primeiroNome } from '../lib/acerto'
import { formatarReais } from '../lib/formatos'
import { somarPartes, type ParteRetirada, type SaldoSocio } from '../lib/retirada'

const ddmm = (d: string) => `${d.slice(8, 10)}/${d.slice(5, 7)}`

/** Dinheiro que já está com o sócio, de cada um */
export type Sobra = { prestadores: number; caixa: number }

/** O que, dentro de uma retirada, é conta da empresa ou reserva (Tata 30/12). O resto é do sócio. */
export default function PartesRetirada({ s, sobra, total, partes, onChange }: {
  s: SaldoSocio; sobra: Sobra; total: number | null; partes: ParteRetirada[]; onChange: (p: ParteRetirada[]) => void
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

  const valorDe = (tipo: 'reserva' | 'caixa') => partes.find((p) => p.tipo === tipo)?.valor ?? null
  const mudarValor = (tipo: 'reserva' | 'caixa', valor: number | null) => {
    const outras = partes.filter((p) => p.tipo !== tipo)
    onChange(valor == null || valor === 0 ? outras : [...outras, { tipo, descricao: tipo === 'caixa' ? 'Dinheiro em caixa' : 'Prestadores sem NF', valor }])
  }

  return (
    <fieldset className="w-full flex flex-col gap-4">
      <legend className="font-semibold pb-2">O que desta retirada é da empresa?</legend>
      <section aria-label="Contas da empresa" className="rounded-xl border border-borda bg-white p-3 flex flex-col gap-2">
        <h4 className="font-semibold">Contas da empresa</h4>
        {contas.map((c) => (
          <label key={c.id} className="flex items-center gap-2 min-h-11">
            <input type="checkbox" className="w-6 h-6 shrink-0" checked={partes.some((p) => p.lancamento_id === c.id)}
              onChange={(e) => onChange(e.target.checked
                ? [...partes, { tipo: 'conta', lancamento_id: c.id, descricao: c.descricao, valor: c.valor }]
                : partes.filter((p) => p.lancamento_id !== c.id))} />
            <span className="grow">{c.descricao}{c.extra && <span className="text-suave"> · {c.extra}</span>}</span>
            <span className="font-semibold whitespace-nowrap">{formatarReais(c.valor)}</span>
          </label>
        ))}
        {partes.map((p, i) => p.tipo === 'conta' && !p.lancamento_id && (
          <div key={i} className="flex flex-wrap items-end gap-2">
            <label className="flex flex-col gap-1 grow min-w-40"><span className="text-sm font-semibold">O que foi pago</span>
              <input className="campo" value={p.descricao} maxLength={200} onChange={(e) => trocar(i, { descricao: e.target.value })} />
            </label>
            <div className="w-36"><CampoDinheiro rotulo="Valor pago" valor={p.valor} onChange={(v) => trocar(i, { valor: v })} /></div>
            <Botao variante="discreto" type="button" onClick={() => tirar(i)} aria-label={`Tirar ${p.descricao || 'conta'}`}>Tirar</Botao>
          </div>
        ))}
        <div><Botao variante="secundario" type="button" onClick={() => onChange([...partes, { tipo: 'conta', descricao: '', valor: null }])}>+ Outra conta</Botao></div>
      </section>
      <div className="grid gap-4 sm:grid-cols-2">
        <section aria-label="Prestadores" className="rounded-xl border border-borda bg-white p-3 flex flex-col gap-2">
          <h4 className="font-semibold">Prestadores sem NF</h4>
          <div className="max-w-44"><CampoDinheiro rotulo="Valor para prestadores" valor={valorDe('reserva')} onChange={(v) => mudarValor('reserva', v)} /></div>
          <p className="text-sm text-suave">Só o total. Para quem foi se responde no quadro Prestadores, no alto da tela.{sobra.prestadores > 0 && ` ${primeiroNome(s.nome)} já tem ${formatarReais(sobra.prestadores)} para eles: tire só o que faltar.`}</p>
        </section>
        <section aria-label="Dinheiro em caixa" className="rounded-xl border border-borda bg-white p-3 flex flex-col gap-2">
          <h4 className="font-semibold">Dinheiro em caixa</h4>
          <div className="max-w-44"><CampoDinheiro rotulo="Valor para suprimentos" valor={valorDe('caixa')} onChange={(v) => mudarValor('caixa', v)} /></div>
          <p className="text-sm text-suave">Para os suprimentos das vans.{sobra.caixa > 0 && ` ${primeiroNome(s.nome)} já tem ${formatarReais(sobra.caixa)} em caixa: tire só o que faltar.`}</p>
        </section>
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
