// Contas a pagar (U23): vencidas, desta semana e próximas; "Marcar como paga" pede data, forma e NF.
// A fatura do cartão importada (U24) entra como uma conta só; pagar marca as compras dela (sem lançar de novo).
// Thábata 20/12: as contas fixas do mês seguinte já aparecem (o banco cria um mês antes), a NF pode ser incluída sem
// pagar ("Incluir NF") e as parcelas do cartão que ainda vão cair nas próximas faturas aparecem só para consulta.
import { useEffect, useRef, useState, type ReactNode } from 'react'
import SeletorMes from '../componentes/SeletorMes'
import { Link, useSearchParams } from 'react-router'
import Botao from '../componentes/Botao'
import CampoDinheiro from '../componentes/CampoDinheiro'
import { useCarregar } from '../componentes/Carregavel'
import ListaBusca from '../componentes/ListaBusca'
import { listarSociosAcerto } from '../dados/acerto'
import { listarCategoriasGasto } from '../dados/cadastros'
import { rotuloAcerto } from '../lib/acerto'
import {
  atualizarContasAPagar, definirNfDespesa, idsValorVaria, listarContasAPagar, listarContasDoMes, listarContasFixasPrevistas, listarFornecedores, marcarContaPaga, type ContaFixaPrevista, type ContaPagar,
} from '../dados/contasPagar'
import { listarFaturasAPagar, listarFaturasCartao, listarParcelasFuturas, pagarFaturaCartao } from '../dados/faturaCartao'
import { agruparContas, FORMAS, rotuloForma, semFixasDistantes, textoSemNf, totalDoMes, type FormaPagamento, type ParcelaFutura } from '../lib/contasPagar'
import { inicioMes, rotuloMes } from '../lib/fechamento'
import { formatarReais } from '../lib/formatos'
import { hojeSP } from '../lib/van'

const ddmm = (d: string) => `${d.slice(8, 10)}/${d.slice(5, 7)}`
type Conta = ContaPagar & { fatura?: boolean; pago_em?: string | null; forma_pagamento?: string | null }

/**
 * Sem mês: todas as contas em aberto. Com mês (AAAA-MM-01; Thábata 19/12, "quero ver se as de dezembro estão certas"):
 * as contas que contam naquele mês, pagas e a pagar, e as faturas do cartão que vencem nele.
 */
async function carregar(mes: string | null) {
  // cria as contas fixas do mês e os avisos antes de listar (não duplica)
  let semFixas = false
  await atualizarContasAPagar().catch((e: unknown) => { console.error('atualizar_contas_a_pagar falhou', e); semFixas = true })
  const [lancamentos, fornecedores, categorias, variaveis, faturas, parcelas, socios, fixasPrevistas] = await Promise.all([
    mes ? listarContasDoMes(mes) : listarContasAPagar(), listarFornecedores(), listarCategoriasGasto(), idsValorVaria(),
    mes ? listarFaturasCartao().then((l) => l.filter((f) => inicioMes(f.vencimento) === mes)) : listarFaturasAPagar(),
    // só consulta: se falhar, a tela abre sem elas
    listarParcelasFuturas().catch((e: unknown) => { console.error('parcelas futuras do cartão', e); return [] as ParcelaFutura[] }),
    // só para a etiqueta de quem paga: se falhar, a tela abre sem o nome
    listarSociosAcerto().catch((e: unknown) => { console.error('sócios', e); return [] }),
    // o banco cria as contas fixas até 6 meses à frente; depois disso (ou se faltou criar) aparecem previstas (Tata 31/12)
    mes && mes >= inicioMes(hojeSP())
      ? listarContasFixasPrevistas(mes).catch((e: unknown) => { console.error('contas fixas previstas', e); return null })
      : ([] as ContaFixaPrevista[]),
  ])
  // "Todas em aberto": das contas fixas, até a do mês seguinte (as de mais à frente ficam em "Por mês")
  const todas: Conta[] = [
    ...(mes ? lancamentos : semFixasDistantes(lancamentos, hojeSP())),
    ...faturas.map((f) => ({
      id: f.id, vencimento: f.vencimento, valor: f.total, descricao: `Fatura do cartão ${rotuloMes(f.mes)}`, categoria_id: null,
      fornecedor_id: null, conta_fixa_id: null, nf: null, mes: f.mes, fatura: true, pago_em: f.pago_em, forma_pagamento: f.forma_pagamento,
    })),
  ]
  return {
    contas: todas.filter((c) => !c.pago_em),
    pagas: todas.filter((c) => !!c.pago_em).sort((a, b) => a.vencimento.localeCompare(b.vencimento)),
    variaveis,
    fixasPrevistas,
    semFixas,
    parcelas: mes ? parcelas.filter((p) => inicioMes(p.vencimento) === mes) : parcelas,
    fornecedor: new Map(fornecedores.map((f) => [f.id, f.nome])),
    // fornecedor que não emite NF (Uber, Zul…): pagar sem NF não gera aviso
    // imposto (DAS, INSS) também não tem NF: vale a categoria
    semNf: (c: Conta) => (c.fatura ? '' : textoSemNf(fornecedores.find((f) => f.id === c.fornecedor_id), categorias.find((x) => x.id === c.categoria_id)?.rotulo)),
    socios: new Map(socios.map((s) => [s.id, s.nome])),
    categoria: new Map(categorias.map((c) => [c.id, c.rotulo])),
  }
}

function Pagar({ c, varia, semNf = null, aoPagar, aoVoltar }:
  { c: Conta; varia: boolean; semNf?: string | null; aoPagar: () => void; aoVoltar: () => void }) {
  const [data, setData] = useState(hojeSP())
  const [forma, setForma] = useState<FormaPagamento | null>(null)
  const [nf, setNf] = useState(c.nf ?? '')
  const [valor, setValor] = useState<number | null>(c.valor)
  const [erro, setErro] = useState<string | null>(null)
  const [salvando, setSalvando] = useState(false)
  // sem NF: o primeiro toque só avisa; o segundo paga assim mesmo (Thábata 15/12)
  const [avisouNf, setAvisouNf] = useState(false)
  async function pagar() {
    if (!data) { setErro('Diga a data do pagamento'); return }
    if (!forma) { setErro('Escolha a forma de pagamento'); return }
    if (varia && (valor == null || valor <= 0)) { setErro('Diga o valor pago'); return }
    setErro(null)
    if (!c.fatura && !semNf && !nf.trim() && !avisouNf) { setAvisouNf(true); return }
    setSalvando(true)
    try {
      if (c.fatura) await pagarFaturaCartao(c.id, data, forma)
      else await marcarContaPaga(c.id, data, forma, nf.trim() || null, varia ? valor : null)
      aoPagar()
    } catch (e) {
      setErro((e as Error).message)
    } finally {
      setSalvando(false)
    }
  }
  return (
    <div className="flex flex-col gap-3 p-3 bg-neutro-fundo rounded" role="group" aria-label={`Pagar ${c.descricao ?? 'conta'}`}>
      <label className="flex flex-col gap-1">
        <span className="font-semibold">Paga em</span>
        <input type="date" className="campo" value={data} onChange={(e) => setData(e.target.value)} />
      </label>
      <ListaBusca rotulo="Forma de pagamento" obrigatorio valor={forma}
        opcoes={c.fatura ? FORMAS.filter((f) => f.valor !== 'cartao') : FORMAS}
        onChange={(v) => setForma(v as FormaPagamento | null)} />
      {varia && <CampoDinheiro rotulo="Valor pago" valor={valor} onChange={setValor} />}
      {!c.fatura && semNf && <p role="note">{semNf === 'Imposto' ? 'Imposto não tem NF' : 'Este fornecedor não emite NF'}: sai como "{semNf}".</p>}
      {!c.fatura && !semNf && (
        <label className="flex flex-col gap-1">
          <span className="font-semibold">Número da NF (opcional)</span>
          <input className="campo" value={nf} maxLength={200} title="Mais de uma NF: separe por vírgula" onChange={(e) => setNf(e.target.value)} />
        </label>
      )}
      {avisouNf && !nf.trim() && !erro && (
        <p role="status" className="p-2 rounded bg-aviso border border-amarelo font-semibold">
          Esta conta está sem NF. Se já tiver o número, preencha acima. Se não, toque em "Pagar sem NF" e preencha depois.
        </p>
      )}
      {erro && <p role="alert" className="text-erro font-semibold">{erro}</p>}
      <div className="flex gap-2">
        <Botao onClick={pagar} disabled={salvando}>{avisouNf && !nf.trim() ? 'Pagar sem NF' : 'Confirmar pagamento'}</Botao>
        <Botao variante="voltar" onClick={aoVoltar}>Voltar</Botao>
      </div>
    </div>
  )
}

/** Só a NF, sem pagar (a NF chega antes do pagamento ou depois dele). Vazio tira a NF. */
function NotaConta({ c, aoSalvar, aoVoltar }: { c: Conta; aoSalvar: () => void; aoVoltar: () => void }) {
  const [nf, setNf] = useState(c.nf ?? '')
  const [erro, setErro] = useState<string | null>(null)
  const [salvando, setSalvando] = useState(false)
  async function salvar() {
    setSalvando(true)
    try {
      await definirNfDespesa(c.id, nf.trim())
      aoSalvar()
    } catch (e) {
      setErro((e as Error).message)
    } finally {
      setSalvando(false)
    }
  }
  return (
    <div className="flex flex-col gap-3 p-3 bg-neutro-fundo rounded" role="group" aria-label={`NF de ${c.descricao ?? 'conta'}`}>
      <label className="flex flex-col gap-1 max-w-md">
        <span className="font-semibold">Número da NF</span>
        <input className="campo" value={nf} maxLength={200} title="Mais de uma NF: separe por vírgula" onChange={(e) => setNf(e.target.value)} />
      </label>
      <p className="text-sm text-suave">Vale em todo lugar: Despesas, Relatórios e a planilha do contador. Vazio tira a NF.</p>
      {erro && <p role="alert" className="text-erro font-semibold">{erro}</p>}
      <div className="flex gap-2">
        <Botao onClick={salvar} disabled={salvando}>Salvar NF</Botao>
        <Botao variante="voltar" onClick={aoVoltar}>Voltar</Botao>
      </div>
    </div>
  )
}

/**
 * Marcar várias como pagas de uma vez (Thábata 16/12): data e forma uma vez só; NF fica para depois, sem aviso.
 * Conta de valor variável vai com o valor previsto (corrigir depois em Despesas, se mudou).
 */
function PagarVarias({ contas, aoPagar, aoVoltar }: { contas: Conta[]; aoPagar: () => void; aoVoltar: () => void }) {
  const [data, setData] = useState(hojeSP())
  const [forma, setForma] = useState<FormaPagamento | null>(null)
  const [erro, setErro] = useState<string | null>(null)
  const [salvando, setSalvando] = useState(false)
  const temFatura = contas.some((c) => c.fatura)
  async function pagar() {
    if (!data) { setErro('Diga a data do pagamento'); return }
    if (!forma) { setErro('Escolha a forma de pagamento'); return }
    setErro(null)
    setSalvando(true)
    const falhas: string[] = []
    for (const c of contas) {
      try {
        if (c.fatura) await pagarFaturaCartao(c.id, data, forma)
        else await marcarContaPaga(c.id, data, forma, null, null)
      } catch (e) {
        falhas.push(`${c.descricao ?? 'Conta'}: ${(e as Error).message}`)
      }
    }
    setSalvando(false)
    if (falhas.length) { setErro(`Não deu para pagar: ${falhas.join('; ')}`); return }
    aoPagar()
  }
  return (
    <div className="flex flex-col gap-3 p-3 bg-neutro-fundo rounded" role="group" aria-label="Pagar as escolhidas">
      <p className="font-semibold">{contas.length === 1 ? '1 conta escolhida' : `${contas.length} contas escolhidas`} ·{' '}
        {formatarReais(contas.reduce((t, c) => t + c.valor, 0))}</p>
      <label className="flex flex-col gap-1">
        <span className="font-semibold">Pagas em</span>
        <input type="date" className="campo" value={data} onChange={(e) => setData(e.target.value)} />
      </label>
      <ListaBusca rotulo="Forma de pagamento" obrigatorio valor={forma}
        opcoes={temFatura ? FORMAS.filter((f) => f.valor !== 'cartao') : FORMAS}
        onChange={(v) => setForma(v as FormaPagamento | null)} />
      <p className="text-sm text-suave">A NF pode ser preenchida depois, em Despesas.</p>
      {erro && <p role="alert" className="text-erro font-semibold">{erro}</p>}
      <div className="flex gap-2">
        <Botao onClick={pagar} disabled={salvando}>Confirmar pagamento</Botao>
        <Botao variante="voltar" onClick={aoVoltar}>Voltar</Botao>
      </div>
    </div>
  )
}

export default function ContasPagar({ embutida = false, abas, aoMudar }:
  { embutida?: boolean; abas?: ReactNode; aoMudar?: () => void }) {
  const hoje = hojeSP()
  const [params, setParams] = useSearchParams()
  // abre em "Por mês", no mês atual (Thábata 20/12); ?mes=todas = todas em aberto
  const pedido = params.get('mes') ?? ''
  const mes = pedido === 'todas' ? null : /^\d{4}-\d{2}$/.test(pedido) ? `${pedido}-01` : inicioMes(hoje)
  function escolherMes(novo: string | null) {
    const p = new URLSearchParams(params)
    p.set('mes', novo ? novo.slice(0, 7) : 'todas')
    setParams(p)
  }
  const { dados, erro, recarregar: recarregarLista } = useCarregar(() => carregar(mes), mes)
  // o número da aba "A pagar" acompanha o que foi pago aqui
  const recarregar = () => { recarregarLista(); aoMudar?.() }
  const [notaDe, setNotaDe] = useState<string | null>(null)
  // U113: ?marcar=id1,id2 (vem do "Pagar" do Painel) já abre com essas contas marcadas
  const marcar = params.get('marcar')
  const [escolhidas, setEscolhidas] = useState<Set<string>>(() => new Set(marcar ? marcar.split(',') : []))
  const [pagandoVarias, setPagandoVarias] = useState(false)
  const primeira = useRef(true)
  useEffect(() => {
    setNotaDe(null); setPagandoVarias(false)
    // a 1ª carga mantém o que veio marcado do Painel (só as que existem); depois de pagar, limpa
    if (primeira.current && dados) {
      primeira.current = false
      setEscolhidas((s) => new Set([...s].filter((id) => dados.contas.some((c) => c.id === id))))
    } else if (dados) setEscolhidas(new Set())
  }, [dados])
  function alternar(id: string) {
    setEscolhidas((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n })
  }
  const grupos = dados ? agruparContas(dados.contas, hoje) : null

  function lista(titulo: string, contas: Conta[], vermelho = false) {
    if (!dados) return null
    return (
      <section aria-label={titulo} className="flex flex-col gap-2">
        <h2 className={`font-titulo font-bold text-xl uppercase ${vermelho ? 'text-erro' : ''}`}>{titulo} ({contas.length})</h2>
        {contas.length === 0 ? <p className="text-sm text-suave">Nenhuma.</p> : (
          <ul className="flex flex-col divide-y rolagem">
            {contas.map((c) => (
              <li key={c.id} className="py-2 flex flex-col gap-2">
                <div className={`flex items-center gap-3 ${vermelho ? 'text-erro' : ''}`}>
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 flex-1 min-w-0">
                  <input type="checkbox" className="w-6 h-6" checked={escolhidas.has(c.id)} onChange={() => alternar(c.id)}
                    aria-label={`Escolher ${c.descricao ?? dados.categoria.get(c.categoria_id ?? '') ?? 'conta'}`} />
                  <span className="font-semibold w-14">{ddmm(c.vencimento)}</span>
                  <span className="font-semibold">{c.descricao ?? dados.categoria.get(c.categoria_id ?? '') ?? 'Conta'}</span>
                  <span className="text-sm">{dados.fornecedor.get(c.fornecedor_id ?? '') ?? ''}</span>
                  {c.acerto && <span className="px-2 rounded bg-aviso text-sm font-semibold">{rotuloAcerto(c.acerto, dados.socios.get(c.acerto_socio_id ?? ''))}</span>}
                  {c.nf && <span className="text-sm text-suave">NF {c.nf}</span>}
                  </div>
                  {/* valor e botões sempre à direita, na mesma linha (Thábata 20/12) */}
                  <div className="flex items-center gap-2 shrink-0">
                  <span className="font-semibold whitespace-nowrap">{formatarReais(c.valor)}</span>
                  {podeNf(c) && notaDe !== c.id && (
                    <Botao variante="discreto" onClick={() => { setNotaDe(c.id); setPagandoVarias(false) }}
                      aria-label={`${c.nf ? 'Editar' : 'Incluir'} NF de ${c.descricao ?? 'conta'}`}>{c.nf ? 'Editar NF' : 'Incluir NF'}</Botao>
                  )}
                  </div>
                </div>
                {notaDe === c.id && <NotaConta c={c} aoVoltar={() => setNotaDe(null)} aoSalvar={recarregar} />}
              </li>
            ))}
          </ul>
        )}
      </section>
    )
  }

  function listaPagas(contas: Conta[]) {
    if (!dados) return null
    return (
      <section aria-label="Já pagas" className="flex flex-col gap-2">
        <h2 className="font-titulo font-bold text-xl uppercase">Já pagas ({contas.length})</h2>
        {contas.length === 0 ? <p className="text-sm text-suave">Nenhuma.</p> : (
          <ul className="flex flex-col divide-y rolagem">
            {contas.map((c) => (
              <li key={c.id} className="py-2 flex flex-col gap-2">
                <div className="flex items-center gap-3">
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 flex-1 min-w-0">
                <span className="font-semibold w-14">{ddmm(c.vencimento)}</span>
                <span className="font-semibold">{c.descricao ?? dados.categoria.get(c.categoria_id ?? '') ?? 'Conta'}</span>
                <span className="text-sm">{dados.fornecedor.get(c.fornecedor_id ?? '') ?? ''}</span>
                {c.acerto && <span className="px-2 rounded bg-aviso text-sm font-semibold">{rotuloAcerto(c.acerto, dados.socios.get(c.acerto_socio_id ?? ''))}</span>}
                <span className="text-sm text-suave">paga {c.pago_em ? ddmm(c.pago_em) : ''}{c.forma_pagamento ? ` · ${rotuloForma(c.forma_pagamento)}` : ''}
                  {!c.fatura && (c.nf ? ` · NF ${c.nf}` : ` · ${dados.semNf(c) || 'sem NF'}`)}</span>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                <span className="font-semibold whitespace-nowrap">{formatarReais(c.valor)}</span>
                {podeNf(c) && notaDe !== c.id && (
                  <Botao variante="discreto" onClick={() => setNotaDe(c.id)}
                    aria-label={`${c.nf ? 'Editar' : 'Incluir'} NF de ${c.descricao ?? 'conta'}`}>{c.nf ? 'Editar NF' : 'Incluir NF'}</Botao>
                )}
                </div>
                </div>
                {notaDe === c.id && <NotaConta c={c} aoVoltar={() => setNotaDe(null)} aoSalvar={recarregar} />}
              </li>
            ))}
          </ul>
        )}
      </section>
    )
  }
  // NF: não na fatura (as compras têm a NF delas) nem em fornecedor que não emite NF
  const podeNf = (c: Conta) => !c.fatura && !dados?.semNf(c)

  function listaFixasPrevistas(fixas: ContaFixaPrevista[]) {
    if (!dados || fixas.length === 0) return null
    return (
      <section aria-label="Contas fixas previstas" className="flex flex-col gap-2">
        <h2 className="font-titulo font-bold text-xl uppercase">Contas fixas previstas ({fixas.length})</h2>
        <p className="text-sm text-suave">Só para consulta, com o valor do cadastro. Cada uma vira conta a pagar 6 meses antes.</p>
        <ul className="flex flex-col divide-y rolagem">
          {fixas.map((c) => (
            <li key={c.id} className="py-2 flex flex-wrap items-center gap-x-3 gap-y-1">
              <span className="font-semibold w-14">{ddmm(c.vencimento)}</span>
              <span className="font-semibold">{c.descricao}</span>
              <span className="text-sm">{dados.fornecedor.get(c.fornecedor_id ?? '') ?? ''}</span>
              {c.acerto && <span className="px-2 rounded bg-aviso text-sm font-semibold">{rotuloAcerto(c.acerto, dados.socios.get(c.acerto_socio_id ?? ''))}</span>}
              <span className="ml-auto font-semibold whitespace-nowrap">{formatarReais(c.valor)}</span>
            </li>
          ))}
        </ul>
      </section>
    )
  }

  function listaParcelas(parcelas: ParcelaFutura[]) {
    if (!dados || parcelas.length === 0) return null
    const meses = [...new Set(parcelas.map((p) => inicioMes(p.vencimento)))]
    return (
      <section aria-label="Parcelas do cartão nas próximas faturas" className="flex flex-col gap-2">
        <h2 className="font-titulo font-bold text-xl uppercase">Parcelas do cartão nas próximas faturas ({parcelas.length})</h2>
        <p className="text-sm text-suave">Compras parceladas da última fatura importada. Não se pagam aqui: entram na fatura
          do mês, quando ela for importada.</p>
        {meses.map((m) => {
          const doMes = parcelas.filter((p) => inicioMes(p.vencimento) === m)
          return (
            <details key={m} open={!!mes}>
              <summary className="cursor-pointer min-h-11 flex items-center gap-2">
                <span className="font-semibold">Fatura de {rotuloMes(m)}:</span>
                {formatarReais(doMes.reduce((t, p) => t + Math.round(p.valor * 100), 0) / 100)} em parcelas já conhecidas
              </summary>
              <ul className="flex flex-col divide-y rolagem">
                {doMes.map((p, i) => (
                  <li key={i} className="py-2 flex flex-wrap items-center gap-3">
                    <span className="font-semibold w-14">{ddmm(p.vencimento)}</span>
                    <span className="font-semibold">{p.descricao}</span>
                    <span className="text-sm">parcela {p.parcela}</span>
                    <span className="text-sm">{dados.fornecedor.get(p.fornecedor_id ?? '') ?? ''}</span>
                    <span className="ml-auto font-semibold">{formatarReais(p.valor)}</span>
                  </li>
                ))}
              </ul>
            </details>
          )
        })}
      </section>
    )
  }
  const soma = (l: { valor: number }[]) => l.reduce((t, c) => t + Math.round(c.valor * 100), 0) / 100
  // ainda não são contas a pagar, mas já se sabe que vêm (Tata 31/12)
  const previstoFixas = soma(dados?.fixasPrevistas ?? [])
  const previstoCartao = mes ? soma(dados?.parcelas ?? []) : 0
  const escolhidasLista = dados ? dados.contas.filter((c) => escolhidas.has(c.id)) : []

  return (
    <div className={`flex flex-col gap-4 ${embutida ? '' : 'p-4 max-w-4xl'}`}>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <h1 className="font-titulo font-bold text-3xl uppercase">Contas a pagar{mes ? ` de ${rotuloMes(mes)}` : ''}</h1>
        <div className="flex flex-wrap items-end gap-2" role="group" aria-label="Mês das contas">
          <Botao variante={mes ? 'secundario' : 'discreto'} aria-pressed={!!mes}
            onClick={() => escolherMes(mes ?? inicioMes(hoje))}>Por mês</Botao>
          <Botao variante={mes ? 'discreto' : 'secundario'} aria-pressed={!mes} onClick={() => escolherMes(null)}>Todas em aberto</Botao>
          {mes && <SeletorMes mes={mes} onTrocar={escolherMes} />}
        </div>
      </div>
      {abas}
      <p className="text-sm text-suave">Conta nova: aba <Link className="underline" to="/admin/despesas">Lançadas</Link> › + Nova despesa, com vencimento.</p>
      <p className="text-sm flex flex-wrap gap-x-4">
        <Link className="underline font-semibold min-h-11 inline-flex items-center" to="/admin/contabilidade?aba=cartao">Fatura do cartão</Link>
        <Link className="underline font-semibold min-h-11 inline-flex items-center" to="/admin/contabilidade?aba=extrato">Extrato bancário</Link>
      </p>
      {erro && <p role="alert" className="text-erro font-semibold">{erro}</p>}
      {!dados && !erro && <p>Carregando…</p>}
      {dados && grupos && (
        <>
          {dados.semFixas && <p role="alert" className="text-erro font-semibold">As contas fixas não puderam ser criadas agora, então podem faltar aqui. Recarregue a tela.</p>}
          {!mes && <p className="text-sm text-suave">Das contas fixas, aqui entram até as do mês que vem. As dos outros meses estão em Por mês.</p>}
          {mes ? (
            <div>
              <p className="text-xl font-bold">Contas de {rotuloMes(mes)}: {formatarReais(soma(dados.contas) + soma(dados.pagas))}</p>
              <p>Pagas: {formatarReais(soma(dados.pagas))} · A pagar: {formatarReais(soma(dados.contas))}</p>
              <p className="text-sm text-suave">A conta entra no mês do vencimento; se for paga antes, no mês do pagamento.</p>
              {previstoFixas + previstoCartao > 0 && (
                <p>Previstas: {[previstoFixas > 0 && `contas fixas ${formatarReais(previstoFixas)}`,
                  previstoCartao > 0 && `parcelas do cartão ${formatarReais(previstoCartao)}`].filter(Boolean).join(' · ')}.{' '}
                  <strong>Total com as previstas: {formatarReais(soma(dados.contas) + soma(dados.pagas) + previstoFixas + previstoCartao)}</strong></p>
              )}
              {dados.fixasPrevistas === null && <p role="alert" className="text-erro font-semibold">Não deu para ler as contas fixas previstas. Recarregue a tela.</p>}
            </div>
          ) : (
            <p className="text-xl font-bold">A pagar neste mês: {formatarReais(totalDoMes(dados.contas, hoje))}</p>
          )}
          {lista('Vencidas', grupos.vencidas, true)}
          {lista('Vencem hoje', grupos.semana.filter((c) => c.vencimento === hoje), true)}
          {lista('Esta semana', grupos.semana.filter((c) => c.vencimento !== hoje))}
          {lista('Próximas', grupos.proximas)}
          {mes && listaPagas(dados.pagas)}
          {listaFixasPrevistas(dados.fixasPrevistas ?? [])}
          {listaParcelas(dados.parcelas)}
          {/* no celular e no tablet em pé a barra fica acima do menu de baixo, que é fixo */}
          {/* U113 (prévia aprovada 22/12): um caminho só para pagar. Marca as caixinhas e toca em "Pagar" na barra de baixo */}
          {escolhidas.size > 0 && (
            <div role="region" aria-label="Pagar as escolhidas" className="sticky bottom-[calc(3.5rem+env(safe-area-inset-bottom))] lg:bottom-0 z-10 -mx-4 px-4 py-3 bg-white border-t border-borda shadow flex flex-col gap-3">
              {!pagandoVarias ? (
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-semibold">
                    {escolhidas.size === 1 ? '1 escolhida' : `${escolhidas.size} escolhidas`} · {formatarReais(soma(escolhidasLista))}
                  </span>
                  <Botao onClick={() => { setPagandoVarias(true); setNotaDe(null) }}>Pagar</Botao>
                </div>
              ) : escolhidasLista.length === 1 ? (
                <Pagar c={escolhidasLista[0]} varia={!!escolhidasLista[0].conta_fixa_id && dados.variaveis.has(escolhidasLista[0].conta_fixa_id)}
                  semNf={dados.semNf(escolhidasLista[0]) || null}
                  aoVoltar={() => setPagandoVarias(false)} aoPagar={recarregar} />
              ) : (
                <PagarVarias contas={escolhidasLista} aoVoltar={() => setPagandoVarias(false)} aoPagar={recarregar} />
              )}
            </div>
          )}
        </>
      )}
    </div>
  )
}
