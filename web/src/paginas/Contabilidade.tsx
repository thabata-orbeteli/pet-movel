// Cartão e banco, antes Contabilidade (Thábata 19/12): tudo que vai para o contador num lugar só, em três abas, na ordem em que o mês é
// fechado: Fatura do cartão (subir e conferir), Extrato bancário (subir e conciliar) e Para o contador (escolhe o
// mês e baixa cada arquivo, com um resumo do que ainda falta). As telas de fatura e extrato são as mesmas de antes;
// /admin/fatura-cartao e /admin/extrato-banco continuam funcionando e abrem a aba certa.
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
import ExtratoBanco from './ExtratoBanco'
import FaturaCartao from './FaturaCartao'
import NotasFiscaisMes from '../componentes/NotasFiscaisMes'
import PagamentosContador from '../componentes/PagamentosContador'
import SeletorMes from '../componentes/SeletorMes'
import AvisosDoAssunto from '../componentes/AvisosDoAssunto'

export const ABAS_CONTABILIDADE = [
  ['cartao', 'Fatura do cartão'],
  ['extrato', 'Extrato bancário'],
  ['contador', 'Para o contador'],
] as const
type Aba = (typeof ABAS_CONTABILIDADE)[number][0]

export default function Contabilidade() {
  const [params, setParams] = useSearchParams()
  const pedida = params.get('aba')
  const aba: Aba = ABAS_CONTABILIDADE.some(([k]) => k === pedida) ? (pedida as Aba) : 'cartao'
  // conferência da fatura ainda não guardada: sair da aba a perderia, então pergunta antes
  const [conferindo, setConferindo] = useState(false)
  const [irPara, setIrPara] = useState<Aba | null>(null)
  if (irPara && !conferindo) setIrPara(null)   // guardou ou salvou: a pergunta não vale mais
  function abrir(k: Aba) {
    setIrPara(null)
    // o mês escolhido vale nas três abas
    setParams((p) => { const n = new URLSearchParams(p); n.set('aba', k); return n })
  }
  return (
    <div className="flex flex-col">
      <div className="px-4 pt-4 flex flex-col gap-4">
        <h1 className="font-titulo font-bold text-3xl uppercase">Cartão e banco</h1>
        <Abas rotulo="Abas de Cartão e banco" abas={ABAS_CONTABILIDADE} atual={aba} onTrocar={(k) => (conferindo && k !== aba ? setIrPara(k) : abrir(k))} />
        {irPara && (
          <div role="group" aria-label="Sair da conferência" className="rounded-xl bg-aviso p-3 flex flex-wrap items-center gap-2">
            <p className="font-semibold">A conferência da fatura não foi guardada. Se sair agora, ela se perde.</p>
            <Botao onClick={() => setIrPara(null)}>Continuar na fatura</Botao>
            <Botao variante="secundario" onClick={() => { setConferindo(false); abrir(irPara) }}>Sair sem guardar</Botao>
          </div>
        )}
      </div>
      {aba === 'cartao' && <div className="px-4 pt-3"><AvisosDoAssunto assunto="cartao" /></div>}
      {aba === 'cartao' ? <FaturaCartao aoConferir={setConferindo} /> : aba === 'extrato' ? <ExtratoBanco /> : <EnviarContador />}
    </div>
  )
}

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
  const meses = ultimo === 1 ? nome(1) : `${nome(1)} a ${nome(ultimo)}`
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

const plural = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`

/** Aba "Para o contador": escolhe o mês e baixa tudo dali. */
function EnviarContador() {
  // Tata 20/12: todo calendário de mês abre no mês vigente
  const [mes, setMes] = useMesDaUrl()
  const mesIso = `${mes}-01`
  const ano = Number(mes.slice(0, 4))
  const [aviso, setAviso] = useState<string | null>(null)

  const faturasC = useCarregar(() => Promise.all([listarFaturasCartao(), listarCartoes()]))
  const extratoC = useCarregar(async () => {
    const contas = (await listarContasBancarias()).filter((c) => c.ativa)
    return Promise.all(contas.map(async (c) => ({ conta: c, meses: await extratoMeses(ano, c.id) })))
  }, ano)
  const pagC = useCarregar(() => carregarPagamentosContador(mesIso), mesIso)
  const nfC = useCarregar(() => carregarNotasFiscais(mesIso), mesIso)
  const retC = useCarregar(() => carregarRetirada(mesIso), mesIso)

  const antesC = useCarregar(() => Promise.all([dadosReaisDesde(), planilhasAntes()]))

  // no ano em que o app começou, os meses de antes dele vêm da planilha guardada
  const [desde, antes] = antesC.dados ?? [null, []]
  const temAntes = desde != null && Number(desde.slice(0, 4)) === ano && desde.slice(5, 7) !== '01'
  function mesesAntes(tipo: TipoContador, conta: string | null) {
    if (!temAntes) return null
    return (
      <MesesAntes desde={desde} guardados={antes.find((a) => a.tipo === tipo && a.conta_id === conta)?.abas.length ?? 0}
        aoEscolher={(arquivo) => baixar(async () => {
          await guardarPlanilhaAntes(tipo, conta, lerAntes(lerAbas(new Uint8Array(await arquivo.arrayBuffer())), desde))
          antesC.recarregar()
        })} />
    )
  }

  const [faturas, cartoes] = faturasC.dados ?? [[], []]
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
    <main className="p-4 flex flex-col gap-4 max-w-4xl">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <h2 className="font-titulo font-bold text-2xl uppercase">Para o contador · {rotuloMes(mesIso)}</h2>
        <SeletorMes mes={mesIso} onTrocar={(m) => setMes(m.slice(0, 7))} />
      </div>
      <p role="status" aria-label="Resumo do mês" className="p-3 rounded-xl bg-white border border-borda font-semibold">
        {marca(extratoOk, 'Extrato subido', 'Extrato não subido')}
        {' · '}{marca(faturaOk, 'Fatura importada', 'Fatura não importada')}
        {' · '}{pag ? (semNf ? plural(semNf, 'pagamento sem NF', 'pagamentos sem NF') : 'Todos os pagamentos com NF ✓') : '…'}
      </p>
      {erros.map((e) => <p key={e} role="alert" className="text-erro font-semibold">{e}</p>)}
      {aviso && <p role="alert" className="text-erro font-semibold">{aviso}</p>}

      <ul className="flex flex-col gap-2" aria-label="Arquivos para o contador">
        {faturasC.dados && (
          <Item titulo={`Faturas do cartão ${ano} (uma aba por mês)`} falta={doMes.length === 0} embaixo={mesesAntes('cartao', null)}
            situacao={doMes.length === 0 ? `Nenhuma fatura de ${rotuloMes(mesIso)} importada. Suba na aba Fatura do cartão.`
              : doMes.map((f) => `${cartoes.length > 1 ? `${nomeCartao(f.cartao_id)}, ` : ''}${rotuloMes(f.mes)}: ${formatarReais(f.total)}${f.pago_em ? '' : ' (ainda não paga)'}`).join(' · ')}>
            <Botao variante="secundario" onClick={() => void baixar(() => baixarFaturasAno(ano))}>Baixar</Botao>
          </Item>
        )}

        {extratoC.dados && contas.length === 0 && (
          <Item titulo="Extrato bancário" falta situacao="Nenhuma conta bancária cadastrada (aba Extrato bancário)." />
        )}
        {extratoDoMes.map(({ conta, mesExt }) => (
          <Item key={conta.id} titulo={`Extratos ${ano}${contas.length > 1 ? ` · ${conta.nome}` : ''} (uma aba por mês)`} falta={!mesExt?.linhas} embaixo={mesesAntes('extrato', conta.id)}
            situacao={mesExt?.linhas
              ? `${rotuloMes(mesIso)} no sistema: ${plural(mesExt.linhas, 'linha', 'linhas')}${mesExt.pendentes ? `, ${plural(mesExt.pendentes, 'sem NF', 'sem NF')}` : ', todas com NF'}`
              : `Extrato de ${rotuloMes(mesIso)} ainda não subido.`}>
            <Botao variante="secundario" onClick={() => void baixar(() => baixarExtratosAno(ano, conta.id, contas.length > 1 ? conta.nome : undefined))}>Baixar</Botao>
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
      {/* U86: saíram de Relatórios; aqui é o único lugar */}
      {pag && <PagamentosContador p={pag} recarregar={pagC.recarregar} />}
      {nf && <NotasFiscaisMes n={nf} />}
    </main>
  )
}
