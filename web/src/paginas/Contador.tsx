import Abas from '../componentes/Abas'
import { useState, type ReactNode } from 'react'
import { useSearchParams } from 'react-router'
import Botao from '../componentes/Botao'
import BotaoRecibo from '../componentes/BotaoRecibo'
import { useCarregar } from '../componentes/Carregavel'
import { dadosReaisDesde } from '../dados/agendaFixa'
import { baixarExtratosAno, baixarFaturasAno, guardarPlanilhaAntes, planilhasAntes } from '../dados/contabilidade'
import { extratoMeses, listarContasBancarias } from '../dados/extratoBanco'
import { listarCartoes, listarFaturasCartao } from '../dados/faturaCartao'
import { carregarNotasFiscais, carregarPagamentosContador } from '../dados/relatorios'
import { carregarRetirada } from '../dados/retirada'
import { lerAntes, type TipoContador } from '../lib/contadorAntes'
import { lerAbas } from '../lib/faturaCartao'
import { rotuloMes } from '../lib/fechamento'
import { formatarReais } from '../lib/formatos'
import { baixarPlanilha, nomeArquivo } from '../lib/planilha'
import { abasNotasFiscais, abasPagamentos } from '../lib/relatorios'
import { useMesDaUrl } from '../lib/mesDaUrl'
import NotasFiscaisMes from '../componentes/NotasFiscaisMes'
import PagamentosContador from '../componentes/PagamentosContador'
import SeletorMes from '../componentes/SeletorMes'

/** Uma linha da lista de arquivos: o que é, como está e o botão de baixar. */
function Item({ titulo, situacao, falta, embaixo, children }: { titulo: string; situacao: ReactNode; falta?: boolean; embaixo?: ReactNode; children?: ReactNode }) {
  return (
    <li className={`p-3 rounded-xl border flex flex-wrap items-center justify-between gap-3 ${falta ? 'border-amarelo bg-aviso' : 'border-borda bg-white'}`}>
      <div className="flex flex-col">
        <span className="font-semibold">{titulo}</span>
        <span className="text-sm">{situacao}</span>
        {embaixo}
      </div>
      {children && <div className="flex flex-wrap gap-2">{children}</div>}
    </li>
  )
}

/** Meses de antes do app (Tata 31/12): a planilha que já ia para o contador é guardada só para completar o arquivo do ano. */
function MesesAntes({ desde, guardados, aoEscolher }: { desde: string; guardados: number; aoEscolher: (a: File) => Promise<void> }) {
  const [enviando, setEnviando] = useState(false)
  const ultimo = Number(desde.slice(5, 7)) - 1
  const nome = (m: number) => new Date(Date.UTC(2026, m - 1, 1)).toLocaleDateString('pt-BR', { month: 'long', timeZone: 'UTC' })
  const meses = `${ultimo === 1 ? nome(1) : `${nome(1)} a ${nome(ultimo)}`} de ${desde.slice(0, 4)}`
  return (
    <span className="text-sm flex flex-wrap items-center gap-x-2">
      {guardados ? `Com ${plural(guardados, 'mês', 'meses')} de antes do app.` : `Sem ${meses} (antes do app).`}
      <label className="underline cursor-pointer min-h-11 inline-flex items-center focus-within:outline-2">
        {enviando ? 'Lendo…' : guardados ? 'Trocar planilha' : `Juntar a planilha de ${meses}`}
        <input type="file" accept=".xlsx" className="sr-only" disabled={enviando}
          onChange={(e) => {
            const a = e.target.files?.[0]
            e.target.value = ''
            if (a) { setEnviando(true); void aoEscolher(a).finally(() => setEnviando(false)) }
          }} />
      </label>
    </span>
  )
}

/** Do ano em que o app começou até o seguinte, ou até o maior dos `outros`. */
function anosDesde(inicio: number, ...outros: number[]): number[] {
  return Array.from({ length: Math.max(inicio + 1, ...outros) - inicio + 1 }, (_, i) => inicio + i)
}

const plural = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`

export const ABAS_CONTADOR = [['enviar', 'Enviar no mês'], ['nf', 'NF dos clientes'], ['pagamentos', 'Pagamentos sem NF']] as const

/**
 * Financeiro › Contabilidade (Tata 31/12): saiu de Cartão e banco e virou tela, em três abas: os arquivos do mês, as notas dos
 * clientes e os pagamentos que ainda não têm NF. O mês escolhido vale nas três.
 */
export default function Contador() {
  const [params, setParams] = useSearchParams()
  const aba = ABAS_CONTADOR.find(([a]) => a === params.get('aba'))?.[0] ?? 'enviar'
  // Tata 20/12: todo calendário de mês abre no mês vigente
  const [mes, setMes] = useMesDaUrl()
  const mesIso = `${mes}-01`
  const ano = Number(mes.slice(0, 4))
  const [aviso, setAviso] = useState<string | null>(null)

  const faturasC = useCarregar(() => Promise.all([listarFaturasCartao(), listarCartoes()]))
  const extratoC = useCarregar(async () => {
    // um botão por ano, do ano em que o app começou até o seguinte, como na planilha do cartão (Tata 02/01)
    const [todas, inicio] = await Promise.all([listarContasBancarias(), dadosReaisDesde()])
    const anos = anosDesde(inicio ? Number(inicio.slice(0, 4)) : ano, ano)
    return Promise.all(todas.filter((c) => c.ativa).map(async (c) => {
      const porAno = await Promise.all(anos.map(async (a) => ({ ano: a, meses: await extratoMeses(a, c.id) })))
      return { conta: c, porAno, meses: porAno.find((x) => x.ano === ano)?.meses ?? [] }
    }))
  }, ano)
  const pagC = useCarregar(() => carregarPagamentosContador(mesIso), mesIso)
  const nfC = useCarregar(() => carregarNotasFiscais(mesIso), mesIso)
  const retC = useCarregar(() => carregarRetirada(mesIso), mesIso)

  const antesC = useCarregar(() => Promise.all([dadosReaisDesde(), planilhasAntes()]))

  // no ano em que o app começou, os meses de antes dele vêm da planilha guardada
  const [desde, antes] = antesC.dados ?? [null, []]
  // (cada linha tem o botão de cada ano, então aparece em qualquer mês escolhido)
  const comecouNoMeio = desde != null && desde.slice(5, 7) !== '01'
  function mesesAntes(tipo: TipoContador, conta: string | null) {
    if (!comecouNoMeio) return null
    return (
      <MesesAntes desde={desde} guardados={antes.find((a) => a.tipo === tipo && a.conta_id === conta)?.abas.length ?? 0}
        aoEscolher={(arquivo) => baixar(async () => {
          await guardarPlanilhaAntes(tipo, conta, lerAntes(lerAbas(new Uint8Array(await arquivo.arrayBuffer())), desde))
          antesC.recarregar()
        })} />
    )
  }

  const [faturas, cartoes] = faturasC.dados ?? [[], []]
  // planilha do cartão: uma linha só, com um botão por ano, do ano em que o app começou até o seguinte (Tata 31/12)
  const temAntesCartao = antes.some((a) => a.tipo === 'cartao')
  const anoInicio = desde ? Number(desde.slice(0, 4)) : ano
  const anosFatura = faturas.map((f) => Number(f.mes.slice(0, 4)))
  const anosCartao = anosDesde(anoInicio, ano, ...anosFatura)
    .map((a) => ({ ano: a, tem: anosFatura.includes(a) || (a === anoInicio && temAntesCartao) }))
  const doMes = faturas.filter((f) => f.mes === mesIso)
  const contas = extratoC.dados ?? []
  const extratoDoMes = contas.map((c) => ({ ...c, mesExt: c.meses.find((m) => m.mes === mesIso) }))
  const pag = pagC.dados?.mes === mesIso ? pagC.dados : null
  const semNf = pag?.linhas.filter((l) => l.sem_nf).length ?? 0
  const nf = nfC.dados?.mes === mesIso ? nfC.dados : null
  const socios = retC.dados?.mes === mesIso ? retC.dados.socios.filter((s) => s.confirmada && s.confirmada.distribuicao > 0) : []

  const extratoOk = extratoC.dados ? extratoDoMes.length > 0 && extratoDoMes.every((c) => (c.mesExt?.linhas ?? 0) > 0) : null
  const faturaOk = faturasC.dados ? doMes.length > 0 : null
  const nomeCartao = (id: string | null) => cartoes.find((c) => c.id === id)?.nome ?? 'Cartão'

  async function baixar(fazer: () => Promise<void>) {
    setAviso(null)
    try {
      await fazer()
    } catch (e) {
      setAviso((e as Error).message)
    }
  }

  const erros = [faturasC.erro, extratoC.erro, pagC.erro, nfC.erro, retC.erro, antesC.erro].filter(Boolean)
  const marca = (ok: boolean | null, sim: string, nao: string) => (ok == null ? '…' : ok ? `${sim} ✓` : `${nao} ✗`)

  return (
    <main className="p-4 flex flex-col gap-4 max-w-6xl">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <h1 className="font-titulo font-bold text-3xl uppercase">Contabilidade · {rotuloMes(mesIso)}</h1>
        <SeletorMes mes={mesIso} onTrocar={(m) => setMes(m.slice(0, 7))} />
      </div>
      <Abas rotulo="Abas de Contabilidade" atual={aba}
        abas={ABAS_CONTADOR.map(([a, r]) => [a, a === 'pagamentos' && semNf > 0 ? `${r} · ${semNf}` : r] as const)}
        onTrocar={(a) => setParams((p) => { const n = new URLSearchParams(p); n.set('aba', a); return n })} />
      {erros.map((e) => <p key={e} role="alert" className="text-erro font-semibold">{e}</p>)}
      {aviso && <p role="alert" className="text-erro font-semibold">{aviso}</p>}

      {aba === 'enviar' && <>
      <p role="status" aria-label="Resumo do mês" className="p-3 rounded-xl bg-white border border-borda font-semibold">
        {marca(extratoOk, 'Extrato subido', 'Extrato não subido')}
        {' · '}{marca(faturaOk, 'Fatura importada', 'Fatura não importada')}
        {' · '}{pag ? (semNf ? plural(semNf, 'pagamento sem NF', 'pagamentos sem NF') : 'Todos os pagamentos com NF ✓') : '…'}
      </p>
      <ul className="flex flex-col gap-2" aria-label="Arquivos para o contador">
        {faturasC.dados && (
          <Item titulo="Planilha controle cartão (uma aba por mês)" falta={doMes.length === 0} embaixo={mesesAntes('cartao', null)}
            situacao={doMes.length === 0 ? `Nenhuma fatura de ${rotuloMes(mesIso)} importada. Suba em Cartão e banco › Fatura do cartão.`
              : doMes.map((f) => `${cartoes.length > 1 ? `${nomeCartao(f.cartao_id)}, ` : ''}${rotuloMes(f.mes)}: ${formatarReais(f.total)}${f.pago_em ? '' : ' (ainda não paga)'}`).join(' · ')}>
            {anosCartao.map((a) => (
              <Botao key={a.ano} variante="secundario" disabled={!a.tem} title={a.tem ? undefined : `Nenhuma fatura de ${a.ano} importada`}
                aria-label={`Baixar a planilha do cartão de ${a.ano}`} onClick={() => void baixar(() => baixarFaturasAno(a.ano))}>{a.ano}</Botao>
            ))}
          </Item>
        )}

        {extratoC.dados && contas.length === 0 && (
          <Item titulo="Extrato bancário" falta situacao="Nenhuma conta bancária cadastrada (Cartão e banco › Extrato bancário)." />
        )}
        {extratoDoMes.map(({ conta, mesExt, porAno }) => (
          <Item key={conta.id} titulo={`Extratos${contas.length > 1 ? ` · ${conta.nome}` : ''} (uma aba por mês)`} falta={!mesExt?.linhas} embaixo={mesesAntes('extrato', conta.id)}
            situacao={mesExt?.linhas
              ? `${rotuloMes(mesIso)} no sistema: ${plural(mesExt.linhas, 'linha', 'linhas')}${mesExt.pendentes ? `, ${plural(mesExt.pendentes, 'sem NF', 'sem NF')}` : ', todas com NF'}`
              : `Extrato de ${rotuloMes(mesIso)} ainda não subido.`}>
            {porAno.map(({ ano: a, meses }) => {
              const tem = meses.length > 0 || (a === anoInicio && antes.some((x) => x.tipo === 'extrato' && x.conta_id === conta.id))
              return (
                <Botao key={a} variante="secundario" disabled={!tem} title={tem ? undefined : `Nenhum extrato de ${a} subido`}
                  aria-label={`Baixar os extratos de ${a}${contas.length > 1 ? ` · ${conta.nome}` : ''}`}
                  onClick={() => void baixar(() => baixarExtratosAno(a, conta.id, contas.length > 1 ? conta.nome : undefined))}>{a}</Botao>
              )
            })}
          </Item>
        ))}

        {pag && (
          <Item titulo="Pagamentos do mês" falta={semNf > 0}
            situacao={pag.linhas.length
              ? `${plural(pag.linhas.length, 'pagamento', 'pagamentos')}, ${formatarReais(pag.total)}${semNf ? ` · ${plural(semNf, 'sem NF', 'sem NF')}` : ''}`
              : 'Nenhum pagamento neste mês.'}>
            <Botao variante="secundario" onClick={() => baixarPlanilha(nomeArquivo('Pagamentos para o contador', rotuloMes(mesIso)), abasPagamentos(pag))}>Baixar</Botao>
          </Item>
        )}

        {nf && (
          <Item titulo="Notas fiscais do mês" situacao={`${plural(nf.notas.length, 'nota com tomador', 'notas com tomador')} · total ${formatarReais(nf.total)}`}>
            <Botao variante="secundario" onClick={() => baixarPlanilha(nomeArquivo('Notas fiscais do mês', rotuloMes(mesIso)), abasNotasFiscais(nf))}>Baixar</Botao>
          </Item>
        )}

        {retC.dados?.mes === mesIso && (
          <Item titulo="Recibos de distribuição de lucros"
            situacao={socios.length ? 'Um PDF por sócio.' : 'Nenhuma distribuição de lucros confirmada no mês (Financeiro › Sócios).'}>
            {socios.map((s) => <BotaoRecibo key={s.socio_id} mes={mesIso} socioId={s.socio_id} nome={s.nome} />)}
          </Item>
        )}
      </ul>
      <p className="text-sm text-suave">
        Cartão e extratos: o ano, uma aba por mês. Pagamentos: tudo pago no mês.
        Notas fiscais: o que emitir aos clientes.
      </p>
      </>}
      {aba === 'nf' && (nf ? <NotasFiscaisMes n={nf} /> : !nfC.erro && <p>Carregando…</p>)}
      {aba === 'pagamentos' && (pag ? <PagamentosContador key={mesIso} p={pag} recarregar={pagC.recarregar} /> : !pagC.erro && <p>Carregando…</p>)}
    </main>
  )
}
