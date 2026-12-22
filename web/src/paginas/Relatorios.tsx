import { Fragment, useMemo, useState } from 'react'
import Abas from '../componentes/Abas'
import Botao from '../componentes/Botao'
import { definirNfDespesa } from '../dados/contasPagar'
import { notaGastoCaixa } from '../dados/caixa'
import { Link, useSearchParams } from 'react-router'
import Secao from '../componentes/SecaoRelatorio'
import { ClientesDoParceiro, ReceitasParcerias } from '../componentes/RelatorioParcerias'
import RecibosDoMes from '../componentes/RecibosDoMes'
import IndicadoresPrevisao from '../componentes/IndicadoresPrevisao'
import MetaDoMes from '../componentes/MetaDoMes'
import RetiradaSocio from '../componentes/RetiradaSocio'
import PrevisaoProximoMes from '../componentes/PrevisaoProximoMes'
import FeitoPrestadores from '../componentes/FeitoPrestadores'
import RelatorioCliente from '../componentes/RelatorioCliente'
import RelatorioFaturamento from '../componentes/RelatorioFaturamento'
import ComoCalcula from '../componentes/ComoCalcula'
import { useCarregar } from '../componentes/Carregavel'
import { carregarMetricasClientes, carregarNotasFiscais, carregarPagamentosContador, carregarRelatorios, type LinhaPagamento, type LinhaResultado, type NumerosMes, type Relatorios as Dados } from '../dados/relatorios'
import { inicioMes, rotuloMes, somarMeses } from '../lib/fechamento'
import { formatarReais } from '../lib/formatos'
import {
  abasClientes, abasFluxo, abasNotasFiscais, abasPagamentos, linhasNotas, textoNotasFiscais, formatarCnpj, rotuloForma, abasNf, abasNumeros, linhasFluxo, abasPrestadores, abasProcedimentos, abasDuplas, nomeDupla, abasMultas, dataBr, dataHoraMulta, SITUACAO_MULTA, abasResultado, minutos, ordenarPrestadores, poucosDias, MIN_DIAS_CLASSIFICAR, textoNf, variacao,
  type ColunaPrestador,
} from '../lib/relatorios'
import { somarDiasData as somarDias } from '../lib/pontoAdmin'
import { hojeSP } from '../lib/van'
import { oResponsavel } from '../lib/empresa'

const ddmm = (d: string) => `${d.slice(8, 10)}/${d.slice(5, 7)}`
const nomeMes = (mes: string) => rotuloMes(mes).split(' ')[0]

// Tata 20/12: a Previsão virou duas abas, "Andamento do mês" (meta, indicadores, retirada) e "Próximo mês";
// o Giro foi para Financeiro › Giro. ?aba=previsao (links antigos) abre o Andamento.
type Aba = 'mes' | 'andamento' | 'proximo' | 'cliente'
const ABA_DA_URL: Record<string, Aba> = { previsao: 'andamento', andamento: 'andamento', proximo: 'proximo', cliente: 'cliente' }

const COR_SINAL = { 1: 'text-verde', 0: 'text-suave', [-1]: 'text-erro' } as const

function Numeros({ atual, anterior }: { atual: NumerosMes; anterior: NumerosMes }) {
  const itens: [string, keyof NumerosMes, boolean][] = [
    ['Faturamento', 'faturamento', true],
    ['Visitas', 'visitas', false],
    ['Atendimentos', 'atendimentos', false],
    ['Pets atendidos', 'pets_atendidos', false],
    ['Clientes ativos', 'clientes_ativos', false],
    ['Média por cliente', 'media_por_cliente', true],
    ['Em aberto', 'em_aberto', true],
  ]
  return (
    <>
      <ul className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        {itens.map(([rotulo, chave, reais]) => {
          const a = atual[chave] as number | null
          const v = variacao(a, anterior[chave] as number | null)
          return (
            <li key={chave} aria-label={rotulo} className="rounded-xl border border-borda p-3 flex flex-col gap-1">
              <span className="text-sm text-suave">{rotulo}</span>
              <span className="text-2xl font-bold">{a === null ? '—' : reais ? formatarReais(a) : a.toLocaleString('pt-BR')}</span>
              <span className={`text-sm ${v ? COR_SINAL[v.sinal] : 'text-suave'}`}>
                {v ? `${v.texto} vs ${nomeMes(anterior.mes)}` : 'sem comparação'}
              </span>
            </li>
          )
        })}
      </ul>
      <p className="text-sm text-suave">
        Visita = parada (mesmo condomínio em seguida conta uma). Em aberto = o que falta receber, com meses anteriores.
      </p>
    </>
  )
}

function Procedimentos({ lista }: { lista: Dados['procedimentos'] }) {
  if (lista.length === 0) return <p className="text-suave">Nenhum atendimento finalizado no mês.</p>
  const max = lista[0].quantidade
  return (
    <>
      <ul className="flex flex-col gap-2">
        {lista.map((p) => (
          <li key={p.servico_id}>
            <details>
              <summary className="cursor-pointer min-h-11 flex items-center gap-3">
                <span className="w-32 font-semibold">{p.servico}</span>
                <span className="flex-1 h-3 rounded-full bg-fundo overflow-hidden" aria-hidden="true">
                  <span className="block h-full bg-amarelo" style={{ width: `${Math.round((p.quantidade / max) * 100)}%` }} />
                </span>
                <span className="w-12 text-right font-bold">{p.quantidade}</span>
              </summary>
              <p className="text-sm pl-2">
                Por porte: P {p.por_porte.P} · M {p.por_porte.M} · G {p.por_porte.G}
                <br />
                Por van: {p.por_van.map((v) => `${v.van} ${v.quantidade}`).join(' · ')}
              </p>
            </details>
          </li>
        ))}
      </ul>
      <p className="text-sm text-suave">Contagem por pet. Toque no serviço para ver por porte e por van.</p>
    </>
  )
}

function ListaNomes({ titulo, itens }: { titulo: string; itens: { chave: string; texto: string; sub?: string[] }[] }) {
  return (
    <details>
      <summary className="cursor-pointer min-h-11 flex items-center">
        <span className="font-semibold">{titulo}:</span>&nbsp;{itens.length}
      </summary>
      {itens.length === 0 ? <p className="text-sm text-suave">Nenhum.</p> : (
        <ul className="text-sm list-disc pl-6">{itens.map((i) => (
          <li key={i.chave}>
            {i.texto}
            {i.sub && <ul className="list-[circle] pl-6 text-suave">{i.sub.map((s, n) => <li key={n}>{s}</li>)}</ul>}
          </li>
        ))}</ul>
      )}
    </details>
  )
}

/** Atendidos e reativados (Thábata 20/12): carregam sozinhos, como os pagamentos. Cancelados saíram da tela (Tata 20/12). */
function MaisClientes({ mes }: { mes: string }) {
  const { dados, erro } = useCarregar(() => carregarMetricasClientes(mes), mes)
  const m = dados?.mes === mes ? dados : null
  if (erro) return <p role="alert" className="text-erro font-semibold">{erro}</p>
  if (!m) return <p className="text-sm text-suave">Carregando…</p>
  return (
    <>
      <ListaNomes titulo="Atendidos no mês"
        itens={m.atendidos.map((x) => ({ chave: x.cliente_id, texto: `${x.nome} · ${x.n === 1 ? '1 atendimento' : `${x.n} atendimentos`}` }))} />
      <ListaNomes titulo="Reativados (voltaram após mais de 90 dias sem vir)"
        itens={m.voltaram.map((x) => ({ chave: x.cliente_id, texto: `${x.nome} · voltou em ${ddmm(x.voltou)}, ${x.dias} dias sem vir` }))} />
    </>
  )
}

function Clientes({ c, mes }: { c: Dados['clientes']; mes: string }) {
  const f = c.frequencias
  return (
    <div className="flex flex-col gap-2">
      <MaisClientes mes={mes} />
      <ListaNomes titulo="Novos no mês" itens={c.novos.map((x) => ({ chave: x.cliente_id, texto: `${x.nome} (desde ${ddmm(x.primeiro)})` }))} />
      <ListaNomes titulo="Pararam (90 dias sem atendimento, sem agenda fixa)"
        itens={c.pararam.map((x) => ({ chave: x.cliente_id, texto: `${x.nome} · último em ${ddmm(x.ultimo)} (${x.dias} dias)` }))} />
      {/* só estes cinco itens em Clientes (Tata 20/12); mensal com dia fixo só aparece se houver */}
      <p aria-label="Frequências">
        <span className="font-semibold">Semanal · quinzenal{f.mensal > 0 ? ' · mensal' : ''} · avulso:</span>{' '}
        {[f.semanal, f.quinzenal, ...(f.mensal > 0 ? [f.mensal] : []), f.avulso].join(' · ')}
      </p>
    </div>
  )
}

const COLUNAS_RESULTADO: [keyof Omit<LinhaResultado, 'nome'>, string][] = [
  ['atendimentos', 'Atendimentos'], ['faturamento', 'Faturamento'], ['despesas_van', 'Despesas'], ['prestadores', 'Prestadores'],
  ['margem', 'Margem da van'], ['receitas', 'Receitas'], ['rateio', 'Rateio'], ['das', 'Impostos'], ['reservas', 'Férias'],
  ['resultado', 'Resultado'],
]

function Resultado({ r, ret }: { r: Dados['resultado']; ret?: Dados['retirada'] }) {
  const celula = (k: string, v: number) => (k === 'atendimentos' ? v.toLocaleString('pt-BR') : v === 0 ? '—' : formatarReais(v))
  const c = ret?.confirmada
  const parte = new Map((ret?.vans ?? []).map((v) => [v.van_id, v.retirada ?? 0]))
  const extras = (resultado: number, retirada: number) => c && (
    <>
      <td className="py-2 pr-3 text-right whitespace-nowrap">{celula('retirada', retirada)}</td>
      <td className={`py-2 pr-3 text-right whitespace-nowrap ${resultado - retirada < 0 ? 'text-erro' : ''}`}>{celula('sobra', resultado - retirada)}</td>
    </>
  )
  return (
    <>
      <div className="overflow-x-auto rolagem">
        <table className="w-full text-sm" aria-label="Resultado por van">
          <thead>
            <tr className="text-left border-b border-borda">
              <th className="py-2 pr-3">Van</th>
              {COLUNAS_RESULTADO.map(([k, rot]) => <th key={k} className="py-2 pr-3 text-right whitespace-nowrap">{rot}</th>)}
              {c && <th className="py-2 pr-3 text-right whitespace-nowrap">Retirada do sócio</th>}
              {c && <th className="py-2 pr-3 text-right whitespace-nowrap">Fica na empresa</th>}
            </tr>
          </thead>
          <tbody>
            {r.vans.map((v) => (
              <tr key={v.van_id} className="border-b border-borda">
                <th scope="row" className="py-2 pr-3 text-left">{v.nome}</th>
                {COLUNAS_RESULTADO.map(([k]) => <td key={k} className="py-2 pr-3 text-right whitespace-nowrap">{celula(k, v[k])}</td>)}
                {extras(v.resultado, parte.get(v.van_id) ?? 0)}
              </tr>
            ))}
            <tr className="font-bold">
              <th scope="row" className="py-2 pr-3 text-left">Total</th>
              {COLUNAS_RESULTADO.map(([k]) => <td key={k} className="py-2 pr-3 text-right whitespace-nowrap">{celula(k, r.total[k])}</td>)}
              {extras(r.total.resultado, c?.valor ?? 0)}
            </tr>
          </tbody>
        </table>
      </div>
      <p className="text-sm text-suave">Resultado = o que sobra da van depois de despesas, prestadores, rateio, impostos e férias.</p>
      <ComoCalcula>
        Resultado = o que sobra da van depois de todas as despesas (é o que fica para {oResponsavel()}). Margem da van = faturamento −
        despesas da van − prestadores. Resultado = margem + receitas − rateio das despesas divididas − impostos (DAS, pelo faturamento
        do mês anterior) − reserva de férias. Prestadores = valor total das semanas pagas com sábado no mês (diárias ou horas,
        comissões, G, extra e correções de ganho), na van onde o trabalho aconteceu; os vales não entram (são adiantamento).
        {c ? ' Com a retirada do mês confirmada (Previsão), ela aparece dividida pelas vans de acordo com o resultado de cada uma (van com resultado zero ou negativo não paga parte); "Fica na empresa" = resultado − retirada (Capital Pet).' : ' Quando a retirada do mês for confirmada (aba Previsão), aparecem a parte de cada van e o que fica na empresa.'}
      </ComoCalcula>
    </>
  )
}

// Thábata 20/12: os pagamentos que podem ter NF ganham "Incluir NF"/"Editar NF" (vale em todo lugar: grava na própria
// despesa, compra do cartão ou gasto do caixa). Fornecedor que não emite NF não ganha o botão nem o destaque.
const CUPOM = 'Cupom (foto)'
const podeNf = (l: LinhaPagamento) => !!l.id && ['despesa', 'cartao', 'caixa'].includes(l.origem) && !l.fornecedor_sem_nf
const temNf = (l: LinhaPagamento) => !!l.nf && l.nf !== CUPOM

function NotaPagamento({ l, aoSalvar, aoVoltar }: { l: LinhaPagamento; aoSalvar: () => void; aoVoltar: () => void }) {
  const [nf, setNf] = useState(temNf(l) ? l.nf ?? '' : '')
  const [erro, setErro] = useState<string | null>(null)
  const [salvando, setSalvando] = useState(false)
  async function salvar() {
    if (!l.id) return
    setSalvando(true)
    try {
      if (l.origem === 'caixa') await notaGastoCaixa(l.id, nf.trim())
      else await definirNfDespesa(l.id, nf.trim())
      aoSalvar()
    } catch (e) {
      setErro((e as Error).message)
    } finally {
      setSalvando(false)
    }
  }
  return (
    <div className="flex flex-col gap-2 p-2 bg-gray-50" role="group" aria-label={`NF de ${l.descricao ?? 'pagamento'}`}>
      <label className="flex flex-col gap-1 max-w-md">
        <span className="text-sm font-semibold">Número da NF</span>
        <input className="campo" value={nf} maxLength={200} title="Mais de uma NF: separe por vírgula" onChange={(e) => setNf(e.target.value)} />
      </label>
      <p className="text-sm text-suave">Vale em todo lugar (Despesas, Contas a pagar, planilha do contador). Vazio tira a NF.</p>
      {erro && <p role="alert" className="text-erro font-semibold">{erro}</p>}
      <div className="flex gap-2">
        <Botao onClick={() => void salvar()} disabled={salvando}>Salvar NF</Botao>
        <Botao variante="secundario" onClick={aoVoltar}>Voltar</Botao>
      </div>
    </div>
  )
}

/** Pagamentos do mês para o contador (U28): carrega sozinho, para não atrasar os outros relatórios. */
function Pagamentos({ mes }: { mes: string }) {
  const { dados, erro, recarregar } = useCarregar(() => carregarPagamentosContador(mes), mes)
  const [notaDe, setNotaDe] = useState<string | null>(null)
  const p = dados?.mes === mes ? dados : null
  const semNf = p?.linhas.filter((l) => l.sem_nf).length ?? 0
  return (
    <Secao titulo="Pagamentos para o contador" planilha={p ? { mes: rotuloMes(mes), abas: () => abasPagamentos(p) } : undefined}>
      {erro && <p role="alert" className="text-erro font-semibold">{erro}</p>}
      {!p && !erro && <p>Carregando…</p>}
      {p && p.linhas.length === 0 && <p className="text-suave">Nenhum pagamento neste mês.</p>}
      {p && p.linhas.length > 0 && (
        <>
          {semNf > 0 && <p className="font-semibold">{semNf} {semNf === 1 ? 'pagamento sem NF' : 'pagamentos sem NF'} (destacados em amarelo).</p>}
          <div className="overflow-x-auto rolagem">
            <table className="w-full text-sm" aria-label="Pagamentos para o contador">
              <thead>
                <tr className="text-left border-b border-borda">
                  {['Data', 'Fornecedor', 'CNPJ', 'Descrição', 'Categoria', 'Forma', 'Valor', 'NF', ''].map((c) => (
                    <th key={c} className={`py-2 pr-3 whitespace-nowrap ${c === 'Valor' ? 'text-right' : ''}`}>{c}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {p.linhas.map((l, i) => (
                  <Fragment key={i}>
                  <tr className={`border-b border-borda ${l.sem_nf ? 'bg-amarelo/30' : ''}`}>
                    <td className="py-2 pr-3 whitespace-nowrap">{dataBr(l.data)}</td>
                    <td className="py-2 pr-3">{l.fornecedor ?? '—'}</td>
                    <td className="py-2 pr-3 whitespace-nowrap">{formatarCnpj(l.cnpj)}</td>
                    <td className="py-2 pr-3">{l.descricao}</td>
                    <td className="py-2 pr-3">{l.categoria}</td>
                    <td className="py-2 pr-3">{rotuloForma(l.forma)}</td>
                    <td className="py-2 pr-3 text-right whitespace-nowrap">{formatarReais(l.valor)}</td>
                    <td className="py-2 pr-3 whitespace-nowrap">
                      {l.sem_nf ? <strong>sem NF</strong> : l.nf ?? (l.valor_nf != null ? `NF do mês: ${formatarReais(l.valor_nf)}` : '')}
                    </td>
                    <td className="py-1 pr-3 text-right">
                      {podeNf(l) && notaDe !== l.id && (
                        <Botao variante="discreto" onClick={() => setNotaDe(l.id)}
                          aria-label={`${temNf(l) ? 'Editar' : 'Incluir'} NF de ${l.descricao ?? 'pagamento'}`}>{temNf(l) ? 'Editar NF' : 'Incluir NF'}</Botao>
                      )}
                    </td>
                  </tr>
                  {notaDe !== null && notaDe === l.id && (
                    <tr><td colSpan={9}>
                      <NotaPagamento l={l} aoVoltar={() => setNotaDe(null)} aoSalvar={() => { setNotaDe(null); recarregar() }} />
                    </td></tr>
                  )}
                  </Fragment>
                ))}
                <tr className="font-bold">
                  <th scope="row" colSpan={6} className="py-2 pr-3 text-left">Total pago no mês</th>
                  <td className="py-2 pr-3 text-right whitespace-nowrap">{formatarReais(p.total)}</td>
                  <td />
                  <td />
                </tr>
              </tbody>
            </table>
          </div>
        </>
      )}
      <RecibosDoMes mes={mes} />
      <p className="text-sm text-suave">
        Tudo o que foi pago no mês, pela data do pagamento. O extrato com NF fica em{' '}
        <Link className="underline" to="/admin/contabilidade?aba=extrato">Cartão e banco › Extrato bancário</Link>.
      </p>
    </Secao>
  )
}

/** Notas fiscais do mês (U35): competência; carrega sozinho, como os pagamentos. Não emite nada. */
function NotasFiscais({ mes }: { mes: string }) {
  const { dados, erro } = useCarregar(() => carregarNotasFiscais(mes), mes)
  const [copiado, setCopiado] = useState(false)
  const [erroCopiar, setErroCopiar] = useState<string | null>(null)
  const n = dados?.mes === mes ? dados : null
  const semCpf = n?.notas.filter((x) => x.sem_cpf).length ?? 0
  async function copiar() {
    if (!n) return
    try {
      await navigator.clipboard.writeText(textoNotasFiscais(n, rotuloMes(mes)))
      setCopiado(true)
      setErroCopiar(null)
    } catch {
      setErroCopiar('Não deu para copiar. Tente de novo.')
    }
  }
  return (
    <Secao titulo="Notas fiscais do mês" planilha={n ? { mes: rotuloMes(mes), abas: () => abasNotasFiscais(n) } : undefined}>
      {erro && <p role="alert" className="text-erro font-semibold">{erro}</p>}
      {!n && !erro && <p>Carregando…</p>}
      {n && (
        <>
          {semCpf > 0 && <p className="font-semibold">{semCpf} {semCpf === 1 ? 'cliente marcado' : 'clientes marcados'} sem CPF/CNPJ (destacados em amarelo): preencha no cadastro.</p>}
          <div className="overflow-x-auto rolagem">
            <table className="w-full max-w-2xl text-sm" aria-label="Notas fiscais do mês">
              <thead>
                <tr className="text-left border-b border-borda">
                  {['Nota', 'Tomador', 'CPF/CNPJ', 'Valor'].map((c) => (
                    <th key={c} className={`py-2 pr-3 whitespace-nowrap ${c === 'Valor' ? 'text-right' : ''}`}>{c}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {linhasNotas(n).map((l) => (
                  <tr key={l.nota} className={`border-b border-borda ${l.documento === 'sem CPF' ? 'bg-amarelo/30' : ''}`}>
                    <td className="py-2 pr-3">{l.nota}</td>
                    <td className="py-2 pr-3">{l.tomador}</td>
                    <td className="py-2 pr-3 whitespace-nowrap">{l.documento === 'sem CPF' ? <strong>sem CPF</strong> : l.documento}</td>
                    <td className="py-2 pr-3 text-right whitespace-nowrap">{formatarReais(l.valor)}</td>
                  </tr>
                ))}
                <tr className="font-bold">
                  <th scope="row" colSpan={3} className="py-2 pr-3 text-left">Total do mês</th>
                  <td className="py-2 pr-3 text-right whitespace-nowrap">{formatarReais(n.total)}</td>
                </tr>
              </tbody>
            </table>
          </div>
          <div>
            <button type="button" className="botao-secundario min-h-11 px-3" onClick={() => void copiar()}>{copiado ? 'Copiado' : 'Copiar lista'}</button>
          </div>
          {erroCopiar && <p role="alert" className="text-erro font-semibold">{erroCopiar}</p>}
        </>
      )}
      <p className="text-sm text-suave">
        Serviços finalizados no mês: uma nota por cliente com “Emitir NF” e uma sem tomador com o resto. O app não
        emite a nota.
      </p>
    </Secao>
  )
}

function Fluxo({ f }: { f: Dados['fluxo'] }) {
  const sinal = (v: number) => (v < 0 ? `− ${formatarReais(-v)}` : formatarReais(v))
  return (
    <>
      <table className="w-full max-w-xl text-sm" aria-label="Entradas e saídas">
        <tbody>
          {linhasFluxo(f).map(([rot, v]) => (
            <tr key={rot} className="border-b border-borda">
              <th scope="row" className="py-2 pr-3 text-left font-normal">{rot}</th>
              <td className="py-2 text-right whitespace-nowrap">{v === 0 ? '—' : sinal(v)}</td>
            </tr>
          ))}
          <tr className="font-bold">
            <th scope="row" className="py-2 pr-3 text-left">Saldo do mês</th>
            <td className={`py-2 text-right whitespace-nowrap ${f.saldo < 0 ? 'text-erro' : ''}`}>{sinal(f.saldo)}</td>
          </tr>
        </tbody>
      </table>
      <p className="text-sm text-suave">
        Dinheiro que entrou e saiu no mês, pela data do pagamento (fatura de novembro paga em dezembro entra em dezembro).
      </p>
    </>
  )
}

const COLUNAS_PRESTADOR: [ColunaPrestador, string][] = [
  ['nome', 'Prestador'], ['dias', 'Dias'], ['pets', 'Pets'], ['pets_por_dia', 'Pets por dia'],
  ['intervalo_min', 'Intervalo entre finalizações'], ['tempo_servico_min', 'Tempo de serviço'], ['tosas', 'Tosas'],
  ['problemas', 'Recados de problema'],
]

/** Só quem dá banho e tosa (Thábata 16/12); o motorista aparece em Duplas. */
function soQuemDaBanho(linhas: Dados['prestadores']): Dados['prestadores'] {
  return linhas.filter((l) => l.funcao !== 'motorista')
}

function Prestadores({ linhas }: { linhas: Dados['prestadores'] }) {
  // classificação por pets por dia (Thábata 19/12): quem veio poucos dias fica no fim
  const [coluna, setColuna] = useState<ColunaPrestador>('pets_por_dia')
  const [crescente, setCrescente] = useState(false)
  const ordenadas = useMemo(() => ordenarPrestadores(linhas, coluna, crescente), [linhas, coluna, crescente])
  if (linhas.length === 0) return <p className="text-suave">Ninguém na escala neste mês.</p>
  function ordenar(c: ColunaPrestador) {
    if (c === coluna) setCrescente(!crescente)
    else { setColuna(c); setCrescente(c === 'nome') }
  }
  return (
    <>
      <div className="overflow-x-auto rolagem">
        <table className="w-full text-sm" aria-label="Prestadores">
          <thead>
            <tr className="text-left border-b border-borda">
              {COLUNAS_PRESTADOR.map(([c, rot]) => (
                <th key={c} className="py-1 pr-2" aria-sort={c === coluna ? (crescente ? 'ascending' : 'descending') : 'none'}>
                  <button type="button" className="min-h-11 font-semibold text-left" onClick={() => ordenar(c)}>
                    {rot}{c === coluna ? (crescente ? ' ▲' : ' ▼') : ''}
                  </button>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {ordenadas.map((p) => (
              <tr key={p.prestador_id} className="border-b border-borda">
                <th scope="row" className="py-2 pr-2 text-left">{p.nome}</th>
                <td className="py-2 pr-2">{p.dias}</td>
                <td className="py-2 pr-2">{p.pets}</td>
                <td className="py-2 pr-2">
                  {p.pets_por_dia === null ? '—' : p.pets_por_dia.toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 })}
                  {p.pets_por_dia !== null && <span className="block text-xs text-suave">em {p.dias} {p.dias === 1 ? 'dia' : 'dias'}</span>}
                  {poucosDias(p) && <span className="block text-xs font-semibold">poucos dias</span>}
                </td>
                <td className="py-2 pr-2">{minutos(p.intervalo_min)}</td>
                <td className="py-2 pr-2">
                  {p.funcao === 'motorista' ? '—' : `${minutos(p.tempo_servico_min)} (em ${p.tempo_servico_n ?? 0} de ${p.atendimentos})`}
                </td>
                <td className="py-2 pr-2">{p.tosas || '—'}</td>
                <td className="py-2 pr-2">{p.problemas}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="text-sm text-suave">
        Ordenado por pets por dia; quem veio menos de {MIN_DIAS_CLASSIFICAR} dias fica no fim. Toque no título da coluna para ordenar.
      </p>
      <ComoCalcula>
        Pela escala do dia. Pets por dia compara quem veio mais dias com quem veio menos; quem veio menos de{' '}
        {MIN_DIAS_CLASSIFICAR} dias no mês fica no fim, marcado "poucos dias". Tempo de serviço do "Iniciado" ao
        "Finalizado", só nos atendimentos com os dois toques.
      </ComoCalcula>
    </>
  )
}

function Duplas({ linhas }: { linhas: Dados['duplas'] }) {
  if (linhas.length === 0) return <p className="text-suave">Ninguém na escala neste mês.</p>
  const ordenadas = [...linhas].sort((a, b) => (b.pets_por_dia ?? -1) - (a.pets_por_dia ?? -1) || nomeDupla(a).localeCompare(nomeDupla(b), 'pt-BR'))
  const num = (n: number | null) => (n === null ? '—' : n.toLocaleString('pt-BR', { minimumFractionDigits: 1 }))
  return (
    <>
      <div className="overflow-x-auto rolagem">
        <table className="w-full text-sm" aria-label="Duplas">
          <thead>
            <tr className="text-left border-b border-borda">
              {['Dupla', 'Dias juntos', 'Pets', 'Pets por dia', 'Intervalo', 'Tempo de serviço',
                'Tosas', 'Problemas', `Avisar ${oResponsavel()}`, 'Faturamento', 'Por dia'].map((t) => <th key={t} className="py-2 pr-2">{t}</th>)}
            </tr>
          </thead>
          <tbody>
            {ordenadas.map((d) => (
              <tr key={`${d.motorista_id}:${d.profissionais.join(',')}`} className="border-b border-borda">
                <th scope="row" className="py-2 pr-2 text-left">{nomeDupla(d)}</th>
                <td className="py-2 pr-2">{d.dias}</td>
                <td className="py-2 pr-2">{d.pets}</td>
                <td className="py-2 pr-2">{num(d.pets_por_dia)}</td>
                <td className="py-2 pr-2">{minutos(d.intervalo_min)}</td>
                <td className="py-2 pr-2">{`${minutos(d.tempo_servico_min)} (em ${d.tempo_servico_n} de ${d.atendimentos})`}</td>
                <td className="py-2 pr-2">{d.tosas || '—'}</td>
                <td className="py-2 pr-2">{d.problemas}</td>
                <td className="py-2 pr-2">{d.avisos}</td>
                <td className="py-2 pr-2 text-right">{formatarReais(d.faturamento)}</td>
                <td className="py-2 pr-2 text-right">{d.faturamento_por_dia === null ? '—' : formatarReais(d.faturamento_por_dia)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="text-sm text-suave">
        Profissional + motorista na mesma van e dia, de quem fez mais pets por dia para menos.
      </p>
    </>
  )
}

function NfDoMes({ n, mes }: { n: Dados['nf']; mes: string }) {
  const [copiado, setCopiado] = useState<string | null>(null)
  const [erro, setErro] = useState<string | null>(null)
  const hoje = hojeSP()
  // semanas do mês já terminadas (sábado até hoje) sem ninguém pago
  const semAberto = n.semanas.filter((s) => s.pagas === 0 && somarDias(s.semana, 5) <= hoje)
  async function copiar(l: Dados['nf']['pessoas'][number]) {
    try {
      await navigator.clipboard.writeText(textoNf(l, rotuloMes(mes)))
      setCopiado(l.prestador_id)
      setErro(null)
    } catch {
      setErro('Não deu para copiar. Tente de novo.')
    }
  }
  return (
    <>
      {n.pessoas.length === 0 ? <p className="text-suave">Nenhuma semana paga com sábado neste mês.</p> : (
        <div className="overflow-x-auto rolagem">
          <table className="w-full text-sm" aria-label="NF do mês">
            <thead>
              <tr className="text-left border-b border-borda">
                <th className="py-2 pr-2">Prestador</th>
                <th className="py-2 pr-2 text-right">Semana</th>
                <th className="py-2 pr-2 text-right">Comissões</th>
                <th className="py-2 pr-2 text-right">Extra</th>
                <th className="py-2 pr-2 text-right">Total da NF</th>
                <th className="py-2 pr-2"><span className="sr-only">Copiar</span></th>
              </tr>
            </thead>
            <tbody>
              {n.pessoas.map((l) => (
                <tr key={l.prestador_id} className="border-b border-borda">
                  <th scope="row" className="py-2 pr-2 text-left">
                    {l.nome}
                    <span className="block text-xs font-normal text-suave">
                      {l.semanas_pagas.length} {l.semanas_pagas.length === 1 ? 'semana paga' : 'semanas pagas'}
                      {l.correcoes ? ` · correções ${l.correcoes < 0 ? '− ' : '+ '}${formatarReais(Math.abs(l.correcoes))}` : ''}
                      {l.ajuste ? ` · ajuste ${l.ajuste < 0 ? '− ' : '+ '}${formatarReais(Math.abs(l.ajuste))}` : ''}
                    </span>
                  </th>
                  <td className="py-2 pr-2 text-right whitespace-nowrap">{formatarReais(l.semana)}</td>
                  <td className="py-2 pr-2 text-right whitespace-nowrap">{formatarReais(l.comissoes)}</td>
                  <td className="py-2 pr-2 text-right whitespace-nowrap">{l.extra ? formatarReais(l.extra) : '—'}</td>
                  <td className="py-2 pr-2 text-right whitespace-nowrap font-bold">{formatarReais(l.total)}</td>
                  <td className="py-2 pr-2 text-right">
                    <button type="button" className="botao-secundario min-h-11 px-3" aria-label={`Copiar texto de ${l.nome}`} onClick={() => void copiar(l)}>
                      {copiado === l.prestador_id ? 'Copiado' : 'Copiar texto'}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {erro && <p role="alert" className="text-erro font-semibold">{erro}</p>}
      {semAberto.length > 0 && (
        <p role="status" className="rounded-xl bg-aviso p-3 text-sm">
          Ainda sem ninguém pago: {semAberto.map((s) => `semana de ${ddmm(s.semana)} a ${ddmm(somarDias(s.semana, 5))}`).join(', ')}.
        </p>
      )}
      <p className="text-sm text-suave">
        Valor da NF de cada prestador: semanas pagas com sábado no mês, com comissões, G e extra. Vales não descontam.
      </p>
      <ComoCalcula>
        Semanas pagas com sábado no mês (a semana de 30/11 a 05/12 entra em dezembro): diárias ou horas + todas as
        comissões (com o G) + extra + correções de ganho de semanas já pagas (no mês em que a semana que as recebeu foi
        paga) + ajuste à mão. Vales não descontam.
      </ComoCalcula>
    </>
  )
}

function Multas({ linhas }: { linhas: Dados['multas'] }) {
  if (linhas.length === 0) return <p className="text-suave">Nenhuma multa neste mês.</p>
  return (
    <>
      <div className="overflow-x-auto rolagem">
        <table className="w-full text-sm" aria-label="Multas">
          <thead>
            <tr className="text-left border-b border-borda">
              {['Data e hora', 'Van', 'Local', 'Descrição', 'Valor', 'Vencimento', 'Situação', 'Motorista', 'Profissional']
                .map((t) => <th key={t} className="py-2 pr-2">{t}</th>)}
            </tr>
          </thead>
          <tbody>
            {linhas.map((m) => (
              <tr key={m.id} className="border-b border-borda">
                <th scope="row" className="py-2 pr-2 text-left whitespace-nowrap">{dataHoraMulta(m.data_hora)}</th>
                <td className="py-2 pr-2">{m.van}</td>
                <td className="py-2 pr-2">{m.local || '—'}</td>
                <td className="py-2 pr-2">{m.descricao || '—'}</td>
                <td className="py-2 pr-2 text-right whitespace-nowrap">{formatarReais(m.valor)}</td>
                <td className="py-2 pr-2">{dataBr(m.vencimento)}</td>
                <td className={`py-2 pr-2 ${m.situacao === 'vencida' ? 'text-erro font-semibold' : ''}`}>
                  {SITUACAO_MULTA[m.situacao]}{m.pago_em ? ` em ${dataBr(m.pago_em)}` : ''}
                </td>
                <td className="py-2 pr-2 font-semibold">{m.motorista}</td>
                <td className="py-2 pr-2">{m.profissional}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="text-sm text-suave">
        Pela data da infração, com quem estava na van naquele dia.
      </p>
    </>
  )
}

export default function Relatorios() {
  const [params, setParams] = useSearchParams()
  const pedido = params.get('mes') ?? ''
  const mes = /^\d{4}-\d{2}$/.test(pedido) ? `${pedido}-01` : inicioMes(hojeSP())
  const aba: Aba = ABA_DA_URL[params.get('aba') ?? ''] ?? 'mes'
  const doMes = aba === 'mes'
  const { dados, erro } = useCarregar(() => (doMes ? carregarRelatorios(mes) : Promise.resolve(null)), `${mes}-${aba}`)
  const atual = doMes && dados?.geral.mes === mes ? dados : null
  const trocar = (novo: { mes?: string; aba?: Aba }) => {
    const p: Record<string, string> = { mes: (novo.mes ?? mes).slice(0, 7) }
    const a = novo.aba ?? aba
    if (a !== 'mes') p.aba = a
    setParams(p)
  }

  return (
    <main className="p-4 flex flex-col gap-4 max-w-6xl">
      <div className="flex flex-wrap items-end gap-4 justify-between">
        <div>
          <p className="text-sm text-suave">Mês do calendário · comparado com {nomeMes(somarMeses(mes, -1))}</p>
          <h1 className="font-titulo font-bold text-3xl uppercase">Relatórios de {rotuloMes(mes)}</h1>
        </div>
        <label className="flex flex-col gap-1">
          <span className="text-sm font-semibold">Mês</span>
          <input type="month" className="campo" value={mes.slice(0, 7)}
            onChange={(e) => { if (e.target.value) trocar({ mes: e.target.value }) }} />
        </label>
      </div>
      <Abas rotulo="Abas dos relatórios"
        abas={[['mes', 'Mês'], ['andamento', 'Andamento do mês'], ['proximo', 'Próximo mês'], ['cliente', 'Por cliente']] as const}
        atual={aba} onTrocar={(a) => trocar({ aba: a })} />
      {aba === 'andamento' && <MetaDoMes mes={mes} />}
      {aba === 'andamento' && <IndicadoresPrevisao mes={mes} />}
      {aba === 'andamento' && <RetiradaSocio mes={mes} />}
      {aba === 'proximo' && <PrevisaoProximoMes mes={mes} />}
      {aba === 'proximo' && (
        <p className="text-sm text-suave">O giro da empresa fica em <Link className="underline" to={`/admin/giro?mes=${mes.slice(0, 7)}`}>Financeiro › Giro</Link>.</p>
      )}
      {/* a ficha do cliente abre esta aba já com o cliente escolhido: aí o histórico dele vem primeiro */}
      {aba === 'cliente' && params.get('cliente') && <RelatorioCliente mes={mes} />}
      {aba === 'cliente' && <RelatorioFaturamento mes={mes} />}
      {aba === 'cliente' && !params.get('cliente') && <RelatorioCliente mes={mes} />}
      {doMes && erro && <p role="alert" className="text-erro font-semibold">{erro}</p>}
      {doMes && !atual && !erro && <p>Carregando…</p>}
      {atual && (
        <>
          <Secao titulo="Números do mês" planilha={{ mes: rotuloMes(mes), abas: () => abasNumeros(atual.geral, nomeMes(mes), nomeMes(atual.geral.anterior.mes)) }}>
            <Numeros atual={atual.geral.atual} anterior={atual.geral.anterior} />
          </Secao>
          <Secao titulo="Serviços mais feitos" planilha={{ mes: rotuloMes(mes), abas: () => abasProcedimentos(atual.procedimentos) }}>
            <Procedimentos lista={atual.procedimentos} />
          </Secao>
          <Secao titulo="Clientes" planilha={{ mes: rotuloMes(mes), abas: () => abasClientes(atual.clientes) }}>
            <Clientes c={atual.clientes} mes={mes} />
          </Secao>
          <Secao titulo="Resultado por van" planilha={{ mes: rotuloMes(mes), abas: () => abasResultado(atual.resultado, atual.retirada) }}>
            <Resultado r={atual.resultado} ret={atual.retirada} />
          </Secao>
          <Secao titulo="Entradas e saídas" planilha={{ mes: rotuloMes(mes), abas: () => abasFluxo(atual.fluxo) }}>
            <Fluxo f={atual.fluxo} />
          </Secao>
          <Pagamentos mes={mes} />
          <NotasFiscais mes={mes} />
          <ReceitasParcerias mes={mes} />
          <FeitoPrestadores mes={mes} />
          <Secao titulo="Prestadores" planilha={{ mes: rotuloMes(mes), abas: () => abasPrestadores(soQuemDaBanho(atual.prestadores)) }}>
            <Prestadores linhas={soQuemDaBanho(atual.prestadores)} />
          </Secao>
          <Secao titulo="Duplas" planilha={{ mes: rotuloMes(mes), abas: () => abasDuplas(atual.duplas) }}>
            <Duplas linhas={atual.duplas} />
          </Secao>
          <Secao titulo="Multas" planilha={{ mes: rotuloMes(mes), abas: () => abasMultas(atual.multas) }}>
            <Multas linhas={atual.multas} />
          </Secao>
          <Secao titulo="NF do mês" planilha={{ mes: rotuloMes(mes), abas: () => abasNf(atual.nf) }}>
            <NfDoMes n={atual.nf} mes={mes} />
          </Secao>
          <ClientesDoParceiro mes={mes} />
        </>
      )}
    </main>
  )
}
