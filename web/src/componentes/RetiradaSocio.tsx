import { useState } from 'react'
import Botao from './Botao'
import BotaoRecibo from './BotaoRecibo'
import CampoDinheiro from './CampoDinheiro'
import { useCarregar } from './Carregavel'
import DinheiroPrestadores from './DinheiroPrestadores'
import PartesRetirada, { type Sobra } from './PartesRetirada'
import {
  apagarRetirada, carregarDinheiroPrestadores, carregarRetirada, carregarSaldoRetirada, definirRetiradaExtra, definirSaldoInicial,
  dividirRetirada, lancarRetirada, lancarRetiradaExtrato,
} from '../dados/retirada'
import { primeiroNome } from '../lib/acerto'
import { rotuloMes, somarMeses } from '../lib/fechamento'
import { formatarReais } from '../lib/formatos'
import { aTransferir, motivoSugestao, peloResultado, somarPartes, type ParteRetirada, type RetiradaResumo, type SaldoSocio, type TipoRetirada } from '../lib/retirada'
import { hojeISO } from '../lib/pets'
import ComoCalcula from './ComoCalcula'

const reais = (v: number | null) => (v == null ? '—' : formatarReais(v))
const cor = (v: number | null) => (v == null || v === 0 ? '' : v > 0 ? 'text-verde' : 'text-erro')

/** Financeiro › Retirada do sócio e Capital Pet (U27). */
export default function RetiradaSocio({ mes }: { mes: string }) {
  const { dados, erro, recarregar } = useCarregar(() => carregarRetirada(mes), mes)
  const saldo = useCarregar(() => carregarSaldoRetirada(mes), mes)
  // o resultado do mês anterior: quanto seria do sócio se pegasse tudo, no lugar da retirada padrão (Tata 30/12)
  const mesAntes = somarMeses(mes, -1)
  const antes = useCarregar(async () => {
    const [resumo, sd] = await Promise.all([carregarRetirada(mesAntes), carregarSaldoRetirada(mesAntes)])
    return { mes: mesAntes, resumo, terminou: sd.mes_terminou, extras: Object.fromEntries(sd.socios.map((x) => [x.socio_id, x.extra])) as Record<string, number> }
  }, mesAntes)
  const dinheiro = useCarregar(() => carregarDinheiroPrestadores(mes), mes)
  const r = dados?.mes === mes ? dados : null
  if (erro) return <p role="alert" className="text-erro font-semibold">{erro}</p>
  if (!r) return <p>Carregando…</p>
  const c = r.confirmada
  const saldos = saldo.dados?.mes === mes ? saldo.dados : null
  // pela data do dinheiro, como os outros três números: o depósito do parceiro entra quando a fatura é marcada paga (Tata 31/12)
  const dosSocios = r.entrou != null && r.saiu != null && r.capital_pet != null ? Math.round((r.entrou - r.saiu - r.capital_pet) * 100) / 100 : null
  const mudou = () => { recarregar(); saldo.recarregar(); dinheiro.recarregar(); antes.recarregar() }

  return (
    <section aria-labelledby="sec-retirada" className="bg-white rounded-2xl border border-borda p-4 flex flex-col gap-4">
      <h2 id="sec-retirada" className="font-titulo font-bold text-2xl uppercase">Retirada dos sócios e Capital Pet</h2>
      <dl className="grid gap-3 grid-cols-2 sm:grid-cols-4">
        {([
          ['Entrou em dinheiro no mês', reais(r.entrou ?? null), ''],
          ['Saiu para pagar contas e prestadores', reais(r.saiu ?? null), ''],
          ['Dos sócios no mês (sem contas da empresa)', c ? reais(dosSocios ?? c.valor) : 'nada lançado', ''],
          ['Capital Pet do mês', reais(r.capital_pet), cor(r.capital_pet)],
        ] as const).map(([t, v, k]) => (
          <div key={t} className="rounded-xl bg-fundo p-3">
            <dt className="text-sm text-suave">{t}</dt>
            <dd className={`text-xl font-bold ${k}`}>{v}</dd>
          </div>
        ))}
      </dl>
      <p className="text-sm text-suave">Capital Pet = entrou − saiu − dos sócios, só com o que já foi recebido e pago no mês.</p>
      <p className="text-sm text-suave">Resultado do mês (serviços feitos, pagos ou não): {reais(r.resultado)}. Retirada sugerida: {reais(r.sugerida)}. {motivoSugestao(r)}</p>

      {dinheiro.erro && <p role="alert" className="text-erro font-semibold">{dinheiro.erro}</p>}
      {dinheiro.dados?.mes === mes && <DinheiroPrestadores key={mes} d={dinheiro.dados} socios={r.socios} aoMudar={mudou} />}

      {saldo.erro && <p role="alert" className="text-erro font-semibold">{saldo.erro}</p>}
      {saldos && saldos.socios.length > 0 && (
        <ul className="flex flex-col gap-3" aria-label="Retiradas de cada sócio">
          {saldos.socios.map((s) => (
            <CartaoSocio key={s.socio_id} mes={mes} s={s} sobra={dinheiro.dados?.mes === mes ? { prestadores: dinheiro.dados.sobra_prestadores, caixa: dinheiro.dados.sobra_caixa } : SEM_SOBRA} terminou={saldos.mes_terminou}
              antes={antes.dados?.mes === mesAntes ? antes.dados.resumo : null} antesTerminou={antes.dados?.terminou ?? true} extraAntes={antes.dados?.extras[s.socio_id] ?? 0}
              recibo={(r.socios.find((x) => x.socio_id === s.socio_id)?.confirmada?.distribuicao ?? 0) > 0} aoMudar={mudou} />
          ))}
        </ul>
      )}

      {c && (
        <>
          <dl className="grid gap-3 grid-cols-2 sm:grid-cols-4">
            {([
              ['Pró-labore', reais(c.pro_labore)],
              ['Distribuição de lucros', reais(c.distribuicao)],
              ['Capital Pet acumulado', reais(r.capital_acumulado)],
              ['Meses confirmados', String(r.meses_confirmados)],
            ] as const).map(([t, v]) => (
              <div key={t} className="rounded-xl bg-fundo p-3">
                <dt className="text-sm text-suave">{t}</dt>
                <dd className={`text-lg font-bold ${t === 'Capital Pet acumulado' ? cor(r.capital_acumulado) : ''}`}>{v}</dd>
              </div>
            ))}
          </dl>
          <div className="overflow-x-auto">
            <table className="w-full text-sm" aria-label="Retirada dividida pelas vans">
              <thead>
                <tr className="text-left border-b border-borda">
                  <th className="py-2 pr-3">Van</th>
                  <th className="py-2 pr-3 text-right">Resultado</th>
                  <th className="py-2 pr-3 text-right">Parte da retirada</th>
                  <th className="py-2 pr-3 text-right">Sobra</th>
                </tr>
              </thead>
              <tbody>
                {r.vans.map((v) => (
                  <tr key={v.van_id} className="border-b border-borda">
                    <th scope="row" className="py-2 pr-3 text-left font-normal">{v.nome}</th>
                    <td className="py-2 pr-3 text-right">{reais(v.resultado)}</td>
                    <td className="py-2 pr-3 text-right">{reais(v.retirada)}</td>
                    <td className={`py-2 pr-3 text-right font-semibold ${cor(v.sobra)}`}>{reais(v.sobra)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
      <p className="text-sm text-suave">Lance cada retirada no dia em que saiu da conta. Pró-labore = o valor que caiu na conta. </p>
      <ComoCalcula>
        A retirada não é despesa da van: vem depois do resultado. Sugestão = a soma das retiradas padrão dos sócios, ou o
        resultado se for menor (zero se negativo), dividida pela retirada padrão de cada um. Cada retirada é lançada
        com a data, o tipo (pró-labore, pelo valor que caiu na conta, ou distribuição de lucros) e o valor; o retirado do
        mês é a soma. Direito do mês = a retirada padrão enquanto o mês corre; depois que o mês termina, a sugestão pelo
        resultado. Conta da empresa paga com a retirada (ou dinheiro para prestadores sem NF) não desconta do sócio. Conta do sócio
        paga pela empresa (convênio) desconta. O que um parceiro deposita direto para o sócio vem do relatório dele (Equipe ›
        Parceiros) e desconta junto com o direito do mês, sem sair da conta da empresa. Ainda pode retirar = saldo dos meses anteriores + direito − o que ficou com o
        sócio − contas dele: o que passou desconta do mês seguinte (ou vira retirada extra, que não desconta) e o que sobrou
        fica para o sócio. O direito do mês só entra em "Para transferir agora" quando o mês termina. Capital Pet = o dinheiro
        que entrou no mês (recebido dos clientes pela data do pagamento e outras receitas) − o que saiu (despesas pagas,
        gastos do caixa, prestadores pagos e vales) − o que foi dos sócios (com as contas deles), igual a Relatórios ›
        Resultados › Entradas e saídas; o acumulado soma os meses com retirada. Cada van paga uma parte da retirada proporcional ao resultado dela; van com resultado zero ou negativo não paga.
      </ComoCalcula>
    </section>
  )
}

const SEM_SOBRA: Sobra = { prestadores: 0, caixa: 0 }
const parteSuprimentos = (valor: number): ParteRetirada => ({ tipo: 'caixa', descricao: 'Dinheiro em caixa', valor })
/** Retirada lançada como "Dinheiro para suprimentos": o valor inteiro é do caixa (Tata 30/12). */
const soSuprimentos = (l: { valor: number; partes: ParteRetirada[] }) => l.partes.length === 1 && l.partes[0].tipo === 'caixa' && l.partes[0].valor === l.valor
const ROTULO_TIPO: Record<TipoRetirada, string> = { pro_labore: 'Pró-labore', distribuicao: 'Distribuição de lucros' }
const dataCurta = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`

const mesCurto = (m: string) => rotuloMes(m).split(' ')[0].toLowerCase()

/** Um sócio: saldo, retiradas lançadas no mês e "+ Retirada" (Tata 20/12). */
function CartaoSocio({ mes, s, sobra, antes, antesTerminou, extraAntes, terminou, recibo, aoMudar }: {
  mes: string; s: SaldoSocio; sobra: Sobra; antes: RetiradaResumo | null; antesTerminou: boolean; extraAntes: number; terminou: boolean; recibo: boolean; aoMudar: () => void
}) {
  const hoje = hojeISO()
  const dataPadrao = hoje.slice(0, 7) === mes.slice(0, 7) ? hoje : mes
  const [aberto, setAberto] = useState(false)
  const [data, setData] = useState(dataPadrao)
  const [tipo, setTipo] = useState<TipoRetirada | 'suprimentos'>('distribuicao')
  const [valor, setValor] = useState<number | null>(null)
  const [obs, setObs] = useState('')
  const [partes, setPartes] = useState<ParteRetirada[]>([])
  const [dividindo, setDividindo] = useState<{ id: string; partes: ParteRetirada[] } | null>(null)
  const [apagando, setApagando] = useState<string | null>(null)
  const [tipoExtrato, setTipoExtrato] = useState<Record<string, TipoRetirada | 'suprimentos'>>({})
  const [salvando, setSalvando] = useState(false)
  const [msg, setMsg] = useState<string | null>(null)

  const rodar = async (f: () => Promise<void>) => {
    setSalvando(true)
    setMsg(null)
    try {
      await f()
      aoMudar()
      return true
    } catch (e) {
      setMsg((e as Error).message)
      return false
    } finally {
      setSalvando(false)
    }
  }
  const salvar = async (e: React.FormEvent) => {
    e.preventDefault()
    if (valor == null || valor <= 0) { setMsg('Digite o valor da retirada.'); return }
    if (await rodar(() => lancarRetirada(s.socio_id, data, tipo === 'suprimentos' ? 'distribuicao' : tipo, valor, obs.trim(),
      tipo === 'distribuicao' ? partes : tipo === 'suprimentos' ? [parteSuprimentos(valor)] : []))) {
      setAberto(false); setPartes([]); setValor(null); setObs(''); setData(dataPadrao)
    }
  }
  const pode = s.pode_retirar
  const nome = primeiroNome(s.nome)
  const agora = aTransferir(s)
  const falta = s.contas_empresa.filter((c) => c.situacao === 'falta')
  const doMesAntes = s.a_receber > 0 || extraAntes > 0 ? antes?.socios.find((x) => x.socio_id === s.socio_id)?.sugerida : null
  const tudo = antes && peloResultado(s, antes, extraAntes)
  // já fora o que foi marcado como retirada extra
  const adiantado = Math.max(Math.round((-s.a_receber - s.extra) * 100) / 100, 0)

  return (
    <li className="rounded-xl border border-borda p-3 flex flex-col gap-3" aria-label={s.nome}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="font-semibold">{s.nome}{!s.ativo && <span className="text-suave font-normal"> · inativo</span>}</span>
        {s.ativo && !aberto && (
          <Botao variante="secundario" onClick={() => { setAberto(true); setMsg(null) }}>+ Retirada</Botao>
        )}
      </div>
      <section aria-label={`Para transferir agora: ${s.nome}`} className="rounded-xl border-2 border-amarelo p-3">
        <h3 className="font-titulo font-bold text-xl uppercase">Para transferir agora</h3>
        <h4 className="font-semibold pt-1">{nome}{antes && doMesAntes ? `: o que falta pegar de ${mesCurto(antes.mes)}` : ''}</h4>
        {tudo && doMesAntes ? (
          <fieldset className="text-sm" disabled={salvando}>
            <legend className="sr-only">Quanto {nome} pega de {mesCurto(antes.mes)}</legend>
            {([[`Pegando ${formatarReais(doMesAntes)}`, tudo.padrao, 0], [`Pegando ${formatarReais(antes.resultado)} (resultado todo)`, tudo.total, tudo.passa]] as const).map(([t, v, extra]) => (
              <label key={t} className="flex items-center gap-3 min-h-11 py-1 border-t border-borda font-bold text-base cursor-pointer">
                <input type="radio" name={`pegando-${s.socio_id}`} className="w-5 h-5 shrink-0 accent-escuro" checked={extraAntes === extra}
                  onChange={() => void rodar(() => definirRetiradaExtra(s.socio_id, antes.mes, extra))} />
                <span className="grow">{t}</span><span className="whitespace-nowrap font-semibold">{formatarReais(v)}</span>
              </label>
            ))}
            {extraAntes > 0 && extraAntes !== tudo.passa
              ? <p className="text-erro">O resultado de {mesCurto(antes.mes)} mudou depois da escolha: marque de novo.</p>
              : <p className="text-suave">O saldo e o "Ainda pode retirar" seguem a escolha. O que passa da retirada não desconta de {mesCurto(mes)}.</p>}
          </fieldset>
        ) : (
          <dl className="text-sm">
            <Linha t={doMesAntes ? `Pegando ${formatarReais(doMesAntes)}` : 'Saldo dos meses que já fecharam'} v={agora.dele} forte />
          </dl>
        )}
        {tudo && !antesTerminou && <p className="text-sm text-suave">{mesCurto(antes.mes)[0].toUpperCase()}{mesCurto(antes.mes).slice(1)} ainda tem expediente: o valor muda.</p>}
        <h4 className="font-semibold pt-3">Contas da empresa, à parte</h4>
        <dl className="text-sm">
          <Linha t={falta.length === 0 ? 'Nada a pegar' : `Falta pegar ${falta.length === 1 ? '1 conta' : `${falta.length} contas`}`} v={agora.contas} forte />
        </dl>
        {adiantado > 0 && (
          <details className="text-sm">
            <summary className="min-h-11 flex items-center cursor-pointer">
              <span>{nome} já adiantou <strong>{formatarReais(adiantado)}</strong> {terminou ? 'além do saldo' : 'deste mês'}. <span className="underline">Ver a conta</span></span>
            </summary>
            <dl>
              {s.lancamentos.filter((l) => !l.automatico).map((l) => (
                <Linha key={l.id} t={`${dataCurta(l.data)} · ${l.parceiro ? `${l.parceiro} depositou direto` : l.tipo === 'pro_labore' ? 'Pró-labore' : l.partes.length > 0 ? 'Retirada, sem as contas da empresa' : 'Retirada'}`}
                  v={Math.round((l.valor - somarPartes(l.partes)) * 100) / 100} />
              ))}
              {s.saldo_anterior !== 0 && <Linha t={s.saldo_anterior > 0 ? 'Menos o saldo dos meses anteriores' : 'Mais o que já devia dos meses anteriores'} v={-s.saldo_anterior} />}
              {s.extra > 0 && <Linha t="Menos a retirada extra (não desconta)" v={-s.extra} />}
              <Linha t={terminou ? 'Total além do saldo' : 'Total adiantado deste mês'} v={adiantado} forte />
            </dl>
            {!terminou && (
              <Botao variante="secundario" disabled={salvando} onClick={() => void rodar(() => definirRetiradaExtra(s.socio_id, mes, -s.a_receber))}>
                Pegou a mais: não descontar de {mesCurto(mes)}
              </Botao>
            )}
          </details>
        )}
      </section>

      <dl className="grid gap-2 grid-cols-2 sm:grid-cols-4 text-sm">
        <div><dt className="text-suave">Saldo dos meses anteriores</dt><dd className={`font-bold ${cor(s.saldo_anterior)}`}>{reais(s.saldo_anterior)}</dd></div>
        <div>
          <dt className="text-suave">Direito do mês {terminou ? '(pelo resultado)' : '(retirada padrão)'}</dt>
          <dd className="font-bold">{s.direito == null ? 'sem retirada padrão' : reais(s.direito)}</dd>
        </div>
        <div>
          <dt className="text-suave">Retirado no mês</dt>
          <dd className="font-bold">{reais(s.retirado)}</dd>
          {s.da_empresa > 0 && <dd className="text-suave">{nome}: {formatarReais(s.dele)} · empresa: {formatarReais(s.da_empresa)}</dd>}
          {s.de_parceiro > 0 && <dd className="text-suave">saiu da conta da empresa: {formatarReais(Math.round((s.retirado - s.de_parceiro) * 100) / 100)} · de parceiro: {formatarReais(s.de_parceiro)}</dd>}
        </div>
        {s.contas_dele > 0 && (
          <div>
            <dt className="text-suave">Contas de {nome} pagas pela empresa</dt>
            <dd className="font-bold">{formatarReais(s.contas_dele)}</dd>
            <dd className="text-suave">{s.contas_dele_lista.map((c) => c.descricao).join(', ')}</dd>
          </div>
        )}
        {s.extra > 0 && (
          <div>
            <dt className="text-suave">Retirada extra (não desconta)</dt>
            <dd className="font-bold">{formatarReais(s.extra)}</dd>
            <dd><Botao variante="discreto" disabled={salvando} onClick={() => void rodar(() => definirRetiradaExtra(s.socio_id, mes, 0))}>Desfazer</Botao></dd>
          </div>
        )}
        <div>
          <dt className="text-suave">{pode != null && pode < 0 ? 'Passou (desconta do mês seguinte)' : 'Ainda pode retirar'}</dt>
          <dd className={`font-bold ${cor(pode)}`}>{pode == null ? '—' : reais(Math.abs(pode))}</dd>
          {pode != null && s.a_receber > 0 && pode > s.a_receber && (
            <dd className="text-suave">{formatarReais(s.a_receber)} de {antes ? mesCurto(antes.mes) : 'antes'} + {formatarReais(Math.round((pode - s.a_receber) * 100) / 100)} de {mesCurto(mes)}</dd>
          )}
          {pode != null && pode < 0 && (
            <dd><Botao variante="discreto" disabled={salvando}
              onClick={() => void rodar(() => definirRetiradaExtra(s.socio_id, mes, Math.round((s.extra - pode) * 100) / 100))}>É retirada extra: não descontar</Botao></dd>
          )}
        </div>
      </dl>

      {s.contas_empresa.length > 0 && (
        <section aria-label={`Contas da empresa que ${s.nome} paga`}>
          <h3 className="font-semibold">Contas da empresa que {nome} paga ({falta.length === 0 ? 'nada a pegar' : `falta pegar ${falta.length}`})</h3>
          {/* Tata 30/12: as de meses anteriores ficam separadas, senão parecem duplicadas com as do mês */}
          {[...new Set(s.contas_empresa.map((c) => c.mes ?? mes))].sort().map((m, _, meses) => {
            const contas = s.contas_empresa.filter((c) => (c.mes ?? mes) === m)
            return (
              <div key={m}>
                {(meses.length > 1 || m !== mes) && <h4 className="font-semibold text-sm text-suave pt-2">De {rotuloMes(m)}{m < mes && contas.some((c) => c.situacao === 'falta') ? ', ainda não marcadas em uma retirada' : ''}</h4>}
                <ul className="flex flex-col divide-y divide-borda text-sm" aria-label={`Contas de ${rotuloMes(m)}`}>
                  {contas.map((c) => (
                    <li key={c.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2">
                      <span className="grow">{c.descricao}{c.parcela && <span className="text-suave"> · {c.parcela}</span>}<span className="text-suave"> · vence {dataCurta(c.vencimento)}</span></span>
                      <span className={`px-2 rounded font-semibold ${c.situacao === 'falta' ? 'bg-aviso' : 'text-verde'}`}>
                        {c.situacao === 'falta' ? 'falta pegar' : c.situacao === 'pegou' ? `já pegou em ${dataCurta(c.pego_em ?? mes)}` : 'paga com o saldo'}
                      </span>
                      <span className="font-semibold whitespace-nowrap">{formatarReais(c.valor)}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )
          })}
        </section>
      )}

      {s.lancamentos.length > 0 ? (
        <table className="w-full text-sm max-md:block max-md:[&_tbody]:block max-md:[&_tfoot]:block max-md:[&_tr]:flex max-md:[&_tr]:flex-wrap max-md:[&_td:nth-child(2)]:flex-1 max-md:[&_td:nth-child(4)]:w-full" aria-label={`Retiradas de ${s.nome}`}>
          <tbody>
            {s.lancamentos.map((l) => (
              <tr key={l.id} className="border-b border-borda">
                <td className="py-2 pr-3 whitespace-nowrap">{dataCurta(l.data)}</td>
                <td className="py-2 pr-3">{l.parceiro ? l.automatico ? `${l.parceiro} deposita direto para ${nome} (total do relatório do mês)` : `Faturamento de ${l.parceiro} (depositou direto)` : soSuprimentos(l) ? 'Dinheiro para suprimentos' : ROTULO_TIPO[l.tipo]}{l.observacao && <span className="text-suave"> · {l.observacao}</span>}
                  {l.partes.length > 0 && !soSuprimentos(l) && (
                    <ul className="text-suave">
                      {l.partes.map((p, i) => <li key={i}>{p.descricao}: {formatarReais(p.valor ?? 0)}</li>)}
                      <li>{nome}: {formatarReais(Math.round((l.valor - somarPartes(l.partes)) * 100) / 100)}</li>
                    </ul>
                  )}</td>
                <td className="py-2 pr-3 text-right whitespace-nowrap font-semibold">{formatarReais(l.valor)}</td>
                <td className="py-2 text-right whitespace-nowrap">
                  {l.automatico ? <span className="text-suave">automático</span> : apagando === l.id ? (
                    <span className="inline-flex gap-2">
                      <Botao variante="perigo" disabled={salvando}
                        onClick={async () => { if (await rodar(() => apagarRetirada(l.id))) setApagando(null) }}>Apagar</Botao>
                      <Botao variante="discreto" onClick={() => setApagando(null)}>Cancelar</Botao>
                    </span>
                  ) : (
                    <span className="inline-flex flex-wrap justify-end gap-2">
                      {l.tipo === 'distribuicao' && !l.parceiro && dividindo?.id !== l.id && (
                        <Botao variante="discreto" aria-label={`Contas da empresa na retirada de ${dataCurta(l.data)}`}
                          onClick={() => { setDividindo({ id: l.id, partes: l.partes }); setMsg(null) }}>Contas da empresa</Botao>
                      )}
                      <Botao variante="discreto" className="min-w-24" onClick={() => setApagando(l.id)}>Apagar</Botao>
                    </span>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr>
              <td colSpan={4} className="pt-2 text-suave">
                Pró-labore {formatarReais(s.pro_labore)} + distribuição de lucros {formatarReais(Math.round((s.distribuicao - s.de_parceiro) * 100) / 100)}{s.de_parceiro > 0 && ` + de parceiro ${formatarReais(s.de_parceiro)}`}
              </td>
            </tr>
          </tfoot>
        </table>
      ) : (
        <p className="text-sm text-suave">Nenhuma retirada lançada neste mês.</p>
      )}

      {dividindo && s.lancamentos.some((l) => l.id === dividindo.id) && (
        <div role="group" aria-label="Contas da empresa nesta retirada" className="rounded-xl bg-fundo p-3 flex flex-col gap-3">
          <p className="font-semibold">Retirada de {dataCurta(s.lancamentos.find((l) => l.id === dividindo.id)!.data)}: {formatarReais(s.lancamentos.find((l) => l.id === dividindo.id)!.valor)}</p>
          <PartesRetirada s={s} sobra={sobra} total={s.lancamentos.find((l) => l.id === dividindo.id)!.valor} partes={dividindo.partes}
            onChange={(p) => setDividindo({ ...dividindo, partes: p })} />
          <div className="flex gap-2">
            <Botao disabled={salvando} onClick={async () => { if (await rodar(() => dividirRetirada(dividindo.id, dividindo.partes))) setDividindo(null) }}>Salvar</Botao>
            <Botao variante="voltar" onClick={() => { setDividindo(null); setMsg(null) }}>Cancelar</Botao>
          </div>
        </div>
      )}

      {s.no_extrato.length > 0 && (
        <div className="rounded-xl border border-amarelo bg-aviso/40 p-3 flex flex-col gap-2">
          <p className="font-semibold">No extrato, falta lançar ({s.no_extrato.length})</p>
          <ul className="flex flex-col gap-2" aria-label={`No extrato, falta lançar: ${s.nome}`}>
            {s.no_extrato.map((l) => (
              <li key={l.id} className="flex flex-wrap items-center gap-2 text-sm">
                <span className="whitespace-nowrap">{dataCurta(l.data)}</span>
                <span className="font-semibold whitespace-nowrap">{formatarReais(l.valor)}</span>
                {l.nome && <span className="text-suave truncate max-w-48">{l.nome}</span>}
                <select className="campo ml-auto" aria-label={`Tipo da retirada de ${dataCurta(l.data)}`}
                  value={tipoExtrato[l.id] ?? l.tipo}
                  onChange={(e) => setTipoExtrato((t) => ({ ...t, [l.id]: e.target.value as TipoRetirada | 'suprimentos' }))}>
                  <option value="pro_labore">Pró-labore</option>
                  <option value="distribuicao">Distribuição de lucros</option>
                  <option value="suprimentos">Dinheiro para suprimentos</option>
                </select>
                <Botao variante="secundario" disabled={salvando}
                  onClick={() => void rodar(async () => {
                    const t = tipoExtrato[l.id] ?? l.tipo
                    const id = await lancarRetiradaExtrato(l.id, s.socio_id, t === 'suprimentos' ? 'distribuicao' : t)
                    if (t === 'suprimentos') await dividirRetirada(id, [parteSuprimentos(l.valor)])
                  })}>
                  Lançar
                </Botao>
              </li>
            ))}
          </ul>
        </div>
      )}

      {aberto && (
        <form onSubmit={salvar} aria-label={`Nova retirada de ${s.nome}`} className="flex flex-wrap items-end gap-3 rounded-xl bg-fundo p-3">
          <label className="flex flex-col gap-1 font-semibold">Data
            <input type="date" className="campo" value={data} required onChange={(e) => setData(e.target.value)} />
          </label>
          <label className="flex flex-col gap-1 font-semibold">Tipo
            <select className="campo" value={tipo} onChange={(e) => setTipo(e.target.value as TipoRetirada | 'suprimentos')}>
              <option value="pro_labore">Pró-labore (o que caiu na conta)</option>
              <option value="distribuicao">Distribuição de lucros</option>
              <option value="suprimentos">Dinheiro para suprimentos (caixa das vans)</option>
            </select>
          </label>
          <div className="w-40"><CampoDinheiro rotulo="Valor" valor={valor} onChange={setValor} /></div>
          <label className="flex flex-col gap-1 font-semibold grow min-w-40">Observação
            <input className="campo" value={obs} maxLength={200} onChange={(e) => setObs(e.target.value)} />
          </label>
          {tipo === 'distribuicao' && <PartesRetirada s={s} sobra={sobra} total={valor} partes={partes} onChange={setPartes} />}
          <div className="flex gap-2">
            <Botao type="submit" disabled={salvando}>Salvar</Botao>
            <Botao variante="voltar" type="button" onClick={() => { setAberto(false); setPartes([]); setMsg(null) }}>Cancelar</Botao>
          </div>
        </form>
      )}
      {msg && <p role="alert" className="text-erro font-semibold">{msg}</p>}
      {/* só no começo da conta (o primeiro mês e o seguinte); depois o saldo vem sozinho do mês anterior (Tata 30/12) */}
      {(!s.saldo_desde || mes <= somarMeses(s.saldo_desde, 1)) && <SaldoInicial s={s} mes={mes} salvando={salvando} rodar={rodar} />}
      {recibo && <div><BotaoRecibo mes={mes} socioId={s.socio_id} nome={s.nome} /></div>}
    </li>
  )
}

type Rodar = (f: () => Promise<void>) => Promise<boolean>

function Linha({ t, v, forte = false }: { t: string; v: number; forte?: boolean }) {
  return (
    <div className={`flex justify-between gap-3 py-1 ${forte ? 'border-t border-borda font-bold text-base' : ''}`}>
      <dt>{t}</dt><dd className="whitespace-nowrap font-semibold">{formatarReais(v)}</dd>
    </div>
  )
}

/** De onde a conta do sócio começa: o que ele tinha a receber antes do primeiro mês (Tata 30/12). */
function SaldoInicial({ s, mes, salvando, rodar }: { s: SaldoSocio; mes: string; salvando: boolean; rodar: Rodar }) {
  const [aberto, setAberto] = useState(false)
  const [desde, setDesde] = useState((s.saldo_desde ?? mes).slice(0, 7))
  const [valor, setValor] = useState<number | null>(s.saldo_inicial)
  if (!aberto) return (
    <p className="text-sm text-suave flex flex-wrap items-center gap-2">
      {s.saldo_desde ? `A conta começa em ${s.saldo_desde.slice(5, 7)}/${s.saldo_desde.slice(0, 4)} com ${formatarReais(s.saldo_inicial)}.` : 'Sem saldo inicial definido.'}
      <Botao variante="discreto" onClick={() => setAberto(true)}>{s.saldo_desde ? 'Mudar saldo inicial' : 'Definir saldo inicial'}</Botao>
    </p>
  )
  return (
    <div role="group" aria-label={`Saldo inicial de ${s.nome}`} className="flex flex-wrap items-end gap-3 rounded-xl bg-fundo p-3">
      <label className="flex flex-col gap-1 font-semibold">Primeiro mês da conta
        <input type="month" className="campo" value={desde} onChange={(e) => setDesde(e.target.value)} />
      </label>
      <div className="w-44"><CampoDinheiro rotulo="Tinha a receber" valor={valor} onChange={setValor} aceitaNegativo /></div>
      <Botao disabled={salvando || !desde || Number.isNaN(valor)}
        onClick={async () => { if (await rodar(() => definirSaldoInicial(s.socio_id, `${desde}-01`, valor ?? 0))) setAberto(false) }}>Salvar</Botao>
      <Botao variante="voltar" onClick={() => setAberto(false)}>Cancelar</Botao>
      <p className="text-sm text-suave w-full">Negativo = ele já tinha pego a mais. Use o valor livre, já com os descontos.</p>
    </div>
  )
}
