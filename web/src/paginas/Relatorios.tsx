import { useSearchParams } from 'react-router'
import Abas, { Filtros } from '../componentes/Abas'
import BairrosMaisAtendidos from '../componentes/BairrosMaisAtendidos'
import { useCarregar } from '../componentes/Carregavel'
import ConferirComBanco from '../componentes/ConferirComBanco'
import DiasDaSemana from '../componentes/DiasDaSemana'
import FeitoPrestadores from '../componentes/FeitoPrestadores'
import FornecedoresMaisGasto from '../componentes/FornecedoresMaisGasto'
import GiroEmpresa from '../componentes/GiroEmpresa'
import IndicadoresPrevisao from '../componentes/IndicadoresPrevisao'
import LinkCadastro from '../componentes/LinkCadastro'
import MetasRelatorio from '../componentes/MetasRelatorio'
import RedirecionaTela from '../componentes/RedirecionaTela'
import RelatorioCliente from '../componentes/RelatorioCliente'
import RelatorioFaturamento from '../componentes/RelatorioFaturamento'
import { ReceitasParcerias } from '../componentes/RelatorioParcerias'
import ResumoDespesas from '../componentes/ResumoDespesas'
import ResultadoDoMes from '../componentes/ResultadoDoMes'
import Secao from '../componentes/SecaoRelatorio'
import SeletorMes from '../componentes/SeletorMes'
import TituloOrdenavel, { useOrdem } from '../componentes/TituloOrdenavel'
import { carregarMetricasClientes, carregarRelatorios, carregarRitmoClientes, type NumerosMes, type RitmoClientes, type Relatorios as Dados } from '../dados/relatorios'
import { moduloLigado, oResponsavel } from '../lib/empresa'
import { inicioMes, rotuloMes, somarMeses } from '../lib/fechamento'
import { formatarReais } from '../lib/formatos'
import {
  abasClientes, abasDuplas, abasFluxo, abasMultas, abasNumeros, abasProcedimentos, dataBr, dataHoraMulta, linhasFluxo, minutos, nomeDupla,
  ordenarDuplas, SITUACAO_MULTA, variacao, type ColunaDupla,
} from '../lib/relatorios'
import { hojeSP } from '../lib/van'

const ddmm = (d: string) => `${d.slice(8, 10)}/${d.slice(5, 7)}`
const nomeMes = (mes: string) => rotuloMes(mes).split(' ')[0]

// U86 (Tata 22/12): sem repetidos. Tata 23/12: Relatórios é só para olhar. Tata 31/12: Saídas, Entradas e saídas, Parcerias e Giro
// ficam juntos em Dinheiro, o Histórico fica com o Resultado e Metas é só meta.
const ABAS = [['resultados', 'Resultado'], ['dinheiro', 'Dinheiro'], ['atendimentos', 'Atendimentos'], ['clientes', 'Clientes'], ['equipe', 'Equipe'], ['metas', 'Metas']] as const
type Aba = (typeof ABAS)[number][0]
const VER_RESULTADO = [['mes', 'Resultado do mês'], ['historico', 'Indicadores e histórico']] as const
const VER_DINHEIRO = [['fluxo', 'Entradas e saídas'], ['saidas', 'Para onde foi'], ['parcerias', 'Parcerias'], ['giro', 'Giro']] as const
/** `?aba=cliente` (links antigos) abre a aba Clientes. */
const ABA_DA_URL: Record<string, Aba> = {
  atendimentos: 'atendimentos', clientes: 'clientes', cliente: 'clientes', resultados: 'resultados', equipe: 'equipe',
  dinheiro: 'dinheiro', metas: 'metas',
}
/** Endereços antigos (?aba= ou ?aba=metas&ver=) e onde cada um ficou. */
const MUDOU: Record<string, { aba: Aba; ver: string }> = {
  previsao: { aba: 'metas', ver: 'andamento' }, andamento: { aba: 'metas', ver: 'andamento' }, proximo: { aba: 'metas', ver: 'proximo' },
  saidas: { aba: 'dinheiro', ver: 'saidas' }, 'metas/giro': { aba: 'dinheiro', ver: 'giro' }, 'metas/historico': { aba: 'resultados', ver: 'historico' },
}

const COR_SINAL = { 1: 'text-verde', 0: 'text-suave', [-1]: 'text-erro' } as const

function Numeros({ atual, anterior }: { atual: NumerosMes; anterior: NumerosMes }) {
  const itens: [string, keyof NumerosMes, boolean][] = [
    ['Faturamento', 'faturamento', true],
    ['Visitas', 'visitas', false],
    ['Pets atendidos', 'pets_atendidos', false],
    ['Total de serviços', 'servicos', false],
    ['Clientes ativos', 'clientes_ativos', false],
    ['Média por cliente', 'media_por_cliente', true],
    ['Em aberto', 'em_aberto', true],
  ]
  return (
    <>
      <ul className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        {itens.map(([rotulo, chave, reais]) => {
          const a = (atual[chave] ?? null) as number | null
          const v = variacao(a, (anterior[chave] ?? null) as number | null)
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
        Visita = parada (mesmo condomínio em seguida conta uma). Pets atendidos = cada vez que um pet foi atendido.
        Total de serviços = banho, tosa e os outros serviços feitos, sem os marcados como não feito. Em aberto = o que falta receber, com meses anteriores.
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
                Por porte: P {p.por_porte.P} · M {p.por_porte.M} · G {p.por_porte.G} · GG {p.por_porte.GG ?? 0}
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

/** `chave` = id do cliente: o nome abre o cadastro. */
function ListaNomes({ titulo, itens }: { titulo: string; itens: { chave: string; nome: string; texto: string }[] }) {
  return (
    <details>
      <summary className="cursor-pointer min-h-11 flex items-center">
        <span className="font-semibold">{titulo}:</span>&nbsp;{itens.length}
      </summary>
      {itens.length === 0 ? <p className="text-sm text-suave">Nenhum.</p> : (
        <ul className="text-sm list-disc pl-6">{itens.map((i) => (
          <li key={i.chave}>
            <LinkCadastro clienteId={i.chave}>{i.nome}</LinkCadastro>{i.texto}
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
        itens={m.atendidos.map((x) => ({ chave: x.cliente_id, nome: x.nome, texto: ` · ${x.n === 1 ? '1 atendimento' : `${x.n} atendimentos`}` }))} />
      <ListaNomes titulo="Reativados (voltaram após mais de 90 dias sem vir)"
        itens={m.voltaram.map((x) => ({ chave: x.cliente_id, nome: x.nome, texto: ` · voltou em ${ddmm(x.voltou)}, ${x.dias} dias sem vir` }))} />
    </>
  )
}

/** Vindo menos / vindo mais que o próprio costume (Thábata 23/12). */
function RitmoDosClientes({ mes }: { mes: string }) {
  const { dados, erro } = useCarregar(() => carregarRitmoClientes(mes), mes)
  const r = dados?.mes === mes ? dados : null
  if (erro) return <p role="alert" className="text-erro font-semibold">{erro}</p>
  if (!r) return <p className="text-sm text-suave">Carregando…</p>
  if (!r.pronto_em || mes < r.pronto_em) {
    return (
      <p className="text-sm text-suave">
        <span className="font-semibold">Vindo menos e vindo mais que o costume:</span>{' '}
        {r.pronto_em ? `aparece a partir de ${rotuloMes(r.pronto_em)}, com dois meses de histórico para comparar.` : 'aparece com dois meses de atendimentos finalizados.'}
      </p>
    )
  }
  const itens = (l: RitmoClientes['menos']) => l.map((x) => ({
    chave: x.cliente_id, nome: x.nome,
    texto: ` · ${x.n === 0 ? 'nenhuma vez' : x.n === 1 ? '1 vez' : `${x.n} vezes`}, costuma vir ${x.media.toLocaleString('pt-BR')}`,
  }))
  return (
    <>
      <ListaNomes titulo="Vindo menos que o costume" itens={itens(r.menos)} />
      <ListaNomes titulo="Vindo mais que o costume" itens={itens(r.mais)} />
      <p className="text-sm text-suave">
        Costume = média de vezes por mês nos 3 meses anteriores.
        {r.atual && ' Neste mês já conta o que está marcado; cliente sem agenda fixa só entra em "vindo menos" quando o mês termina.'}
      </p>
    </>
  )
}

function Clientes({ c, mes }: { c: Dados['clientes']; mes: string }) {
  const f = c.frequencias
  return (
    <div className="flex flex-col gap-2">
      <MaisClientes mes={mes} />
      <ListaNomes titulo="Novos no mês" itens={c.novos.map((x) => ({ chave: x.cliente_id, nome: x.nome, texto: ` (desde ${ddmm(x.primeiro)})` }))} />
      <ListaNomes titulo="Pararam (90 dias sem atendimento, sem agenda fixa)"
        itens={c.pararam.map((x) => ({ chave: x.cliente_id, nome: x.nome, texto: ` · último em ${ddmm(x.ultimo)} (${x.dias} dias)` }))} />
      <RitmoDosClientes mes={mes} />
      {/* só estes cinco itens em Clientes (Tata 20/12); mensal com dia fixo só aparece se houver */}
      <p aria-label="Frequências">
        <span className="font-semibold">Semanal · quinzenal{f.mensal > 0 ? ' · mensal' : ''} · avulso:</span>{' '}
        {[f.semanal, f.quinzenal, ...(f.mensal > 0 ? [f.mensal] : []), f.avulso].join(' · ')}
      </p>
    </div>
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
        <strong>Conta no dia do pagamento</strong> (fatura de novembro paga em dezembro entra em dezembro). “Para onde foi” conta no
        vencimento, por isso os totais podem ser diferentes.
      </p>
    </>
  )
}

const COLUNAS_DUPLA: [ColunaDupla, string][] = [
  ['dupla', 'Dupla'], ['dias', 'Dias juntos'], ['pets', 'Pets'], ['pets_por_dia', 'Pets por dia'], ['intervalo_min', 'Intervalo'],
  ['tempo_servico_min', 'Tempo de serviço'], ['tosas', 'Tosas'], ['problemas', 'Problemas'], ['avisos', 'Avisar'],
  ['faturamento', 'Faturamento'], ['faturamento_por_dia', 'Por dia'],
]

function Duplas({ linhas }: { linhas: Dados['duplas'] }) {
  const ordem = useOrdem<ColunaDupla>('pets_por_dia', 'dupla')
  if (linhas.length === 0) return <p className="text-suave">Ninguém na escala neste mês.</p>
  const ordenadas = ordenarDuplas(linhas, ordem.coluna, ordem.crescente)
  const num = (n: number | null) => (n === null ? '—' : n.toLocaleString('pt-BR', { minimumFractionDigits: 1 }))
  return (
    <>
      <div className="overflow-x-auto rolagem">
        <table className="w-full text-sm" aria-label="Duplas">
          <thead>
            <tr className="text-left border-b border-borda">
              {COLUNAS_DUPLA.map(([c, rot]) => (
                <TituloOrdenavel key={c} coluna={c} ordem={ordem} direita={c.startsWith('faturamento')}>
                  {c === 'avisos' ? `${rot} ${oResponsavel()}` : rot}
                </TituloOrdenavel>
              ))}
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
                <td className="py-2 pr-2 text-right whitespace-nowrap">{formatarReais(d.faturamento)}</td>
                <td className="py-2 pr-2 text-right whitespace-nowrap">{d.faturamento_por_dia === null ? '—' : formatarReais(d.faturamento_por_dia)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="text-sm text-suave">
        Profissional + motorista na mesma van e dia. Começa por quem fez mais pets por dia. Toque no título da coluna para ordenar.
      </p>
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
  const [params] = useSearchParams()
  const aba = params.get('aba') ?? ''
  const novo = MUDOU[aba] ?? MUDOU[`${aba}/${params.get('ver')}`]
  return novo ? <RedirecionaTela para="/admin/relatorios" mais={novo} /> : <TodasAsAbas />
}

/** /admin/metas (tela antiga do Financeiro): abre Relatórios › Metas na mesma parte e no mesmo mês. */
export function MetasAntiga() {
  const [params] = useSearchParams()
  return <RedirecionaTela para="/admin/relatorios" mais={{ aba: 'metas', ver: params.get('aba') ?? 'andamento' }} />
}

function TodasAsAbas() {
  const [params, setParams] = useSearchParams()
  const pedido = params.get('mes') ?? ''
  const mes = /^\d{4}-\d{2}$/.test(pedido) ? `${pedido}-01` : inicioMes(hojeSP())
  const abas = ABAS.filter(([a]) => a !== 'metas' || moduloLigado('financeiro'))
  const pedida = ABA_DA_URL[params.get('aba') ?? '']
  const aba = abas.find(([a]) => a === pedida)?.[0] ?? 'resultados'
  const { dados, erro, recarregar } = useCarregar(() => carregarRelatorios(mes), mes)
  const atual = dados?.geral.mes === mes ? dados : null
  const trocar = (novo: { mes?: string; aba?: Aba }) => {
    const p: Record<string, string> = { mes: (novo.mes ?? mes).slice(0, 7), aba: novo.aba ?? aba }
    const ver = params.get('ver')
    if (p.aba === aba && ver) p.ver = ver   // trocar só o mês continua na mesma parte
    setParams(p)
  }
  const verDe = <T extends string>(op: readonly (readonly [T, string])[]) => op.find(([v]) => v === params.get('ver'))?.[0] ?? op[0][0]
  const trocarVer = (ver: string) => setParams({ mes: mes.slice(0, 7), aba, ver })
  const financeiro = moduloLigado('financeiro')
  const opcoesDinheiro = VER_DINHEIRO.filter(([v]) => v !== 'giro' || financeiro)
  const resultado = financeiro ? verDe(VER_RESULTADO) : 'mes'
  const dinheiro = verDe(opcoesDinheiro)
  const esperaDados = !(aba === 'metas' || (aba === 'dinheiro' && dinheiro !== 'fluxo') || (aba === 'resultados' && resultado === 'historico'))
  const planilha = rotuloMes(mes)

  return (
    <main className="p-4 flex flex-col gap-4 max-w-6xl">
      <div className="flex flex-wrap items-end gap-4 justify-between">
        <div>
          <p className="text-sm text-suave">Mês do calendário · comparado com {nomeMes(somarMeses(mes, -1))}</p>
          <h1 className="font-titulo font-bold text-3xl uppercase">Relatórios · {rotuloMes(mes)}</h1>
        </div>
        <SeletorMes mes={mes} onTrocar={(m) => trocar({ mes: m })} />
      </div>
      <Abas rotulo="Abas dos relatórios" abas={abas} atual={aba} onTrocar={(a) => trocar({ aba: a })} />
      {erro && <p role="alert" className="text-erro font-semibold">{erro}</p>}
      {!atual && !erro && esperaDados && <p>Carregando…</p>}

      {aba === 'resultados' && financeiro && <Filtros rotulo="O que ver em Resultado" opcoes={VER_RESULTADO} atual={resultado} onTrocar={trocarVer} />}
      {aba === 'resultados' && resultado === 'mes' && atual && <ResultadoDoMes mes={mes} r={atual.resultado} ret={atual.retirada} />}
      {aba === 'resultados' && resultado === 'historico' && <IndicadoresPrevisao mes={mes} />}

      {aba === 'dinheiro' && <Filtros rotulo="O que ver em Dinheiro" opcoes={opcoesDinheiro} atual={dinheiro} onTrocar={trocarVer} />}
      {aba === 'dinheiro' && dinheiro === 'fluxo' && atual && (
        <Secao titulo="Entradas e saídas" planilha={{ mes: planilha, abas: () => abasFluxo(atual.fluxo) }}>
          <Fluxo f={atual.fluxo} />
          {atual.fluxo.primeiro_mes && <ConferirComBanco fluxo={atual.fluxo} aoSalvar={recarregar} />}
        </Secao>
      )}
      {aba === 'dinheiro' && dinheiro === 'saidas' && <><ResumoDespesas mes={mes} />{financeiro && <FornecedoresMaisGasto mes={mes} />}</>}
      {aba === 'dinheiro' && dinheiro === 'parcerias' && <ReceitasParcerias mes={mes} />}
      {aba === 'dinheiro' && dinheiro === 'giro' && <GiroEmpresa mes={mes} />}

      {aba === 'metas' && <MetasRelatorio mes={mes} />}

      {aba === 'atendimentos' && atual && (
        <>
          <Secao titulo="Números do mês" planilha={{ mes: planilha, abas: () => abasNumeros(atual.geral, nomeMes(mes), nomeMes(atual.geral.anterior.mes)) }}>
            <Numeros atual={atual.geral.atual} anterior={atual.geral.anterior} />
          </Secao>
          <Secao titulo="Serviços mais feitos" planilha={{ mes: planilha, abas: () => abasProcedimentos(atual.procedimentos) }}>
            <Procedimentos lista={atual.procedimentos} />
          </Secao>
          <DiasDaSemana mes={mes} />
        </>
      )}

      {/* Thábata 23/12: o histórico por cliente é sempre o primeiro cartão (a ficha do cliente abre aqui já com ele escolhido) */}
      {aba === 'clientes' && <RelatorioCliente mes={mes} />}
      {aba === 'clientes' && atual && (
        <Secao titulo="Clientes" planilha={{ mes: planilha, abas: () => abasClientes(atual.clientes) }}>
          <Clientes c={atual.clientes} mes={mes} />
        </Secao>
      )}
      {aba === 'clientes' && <RelatorioFaturamento mes={mes} />}
      {aba === 'clientes' && <BairrosMaisAtendidos mes={mes} />}

      {aba === 'equipe' && atual && (
        <>
          <FeitoPrestadores mes={mes} producao={atual.prestadores} />
          <Secao titulo="Duplas" planilha={{ mes: planilha, abas: () => abasDuplas(atual.duplas) }}>
            <Duplas linhas={atual.duplas} />
          </Secao>
          <Secao titulo="Multas" planilha={{ mes: planilha, abas: () => abasMultas(atual.multas) }}>
            <Multas linhas={atual.multas} />
          </Secao>
        </>
      )}
    </main>
  )
}
