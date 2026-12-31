import { Link } from 'react-router'
import { useCarregar } from '../../componentes/Carregavel'
import { carregarPainelMes } from '../../dados/painelVisoes'
import { inicioMes, rotuloMes, somarMeses } from '../../lib/fechamento'
import { formatarReais } from '../../lib/formatos'
import type { MetaMes } from '../../lib/meta'
import { textoAcimaDaMedia, variacaoPct, type PainelMesBanco } from '../../lib/painel'
import { useAtualizar } from '../../lib/useAtualizar'
import { Cartao, Estado, Fonte, Ir, Numero, Variacao } from './partes'

const nomeMes = (mes: string) => rotuloMes(mes).split(' ')[0]
const maiuscula = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)

function Faturado({ meta }: { meta: MetaMes }) {
  const a = meta.acumulado
  // não tem mais expediente no mês (Tata 30/12)
  const acabou = meta.dias_uteis > 0 && a.dias_uteis_passados >= meta.dias_uteis
  const pct = meta.meta ? Math.round((a.faturado / meta.meta) * 100) : null
  const bate = a.projecao != null && meta.meta != null && a.projecao >= meta.meta
  return (
    <div className="flex flex-col gap-1 sm:col-span-3">
      <span className="text-sm text-suave">{acabou ? 'Faturado no mês' : 'Faturado até agora'}{pct != null && ' x meta do mês'}</span>
      <span className="flex flex-wrap items-baseline gap-x-2">
        <span className="font-titulo font-bold text-4xl leading-tight">{formatarReais(a.faturado)}</span>
        {pct != null ? <span className="text-suave">de {formatarReais(meta.meta!)} (meta) · {pct}%</span>
          : <Ir para={`/admin/relatorios?mes=${meta.mes.slice(0, 7)}&aba=metas`}>Definir a meta</Ir>}
      </span>
      {pct != null && (
        <span role="progressbar" aria-label="Faturado sobre a meta do mês" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.min(100, pct)}
          className="h-3.5 rounded-full bg-fundo overflow-hidden">
          <span className="block h-full rounded-full bg-amarelo" style={{ width: `${Math.min(100, pct)}%` }} />
        </span>
      )}
      {a.projecao != null && (
        <span className={`text-sm font-semibold ${meta.meta == null ? '' : bate ? 'text-verde' : 'text-erro'}`}>
          {acabou ? 'O mês fechou em' : 'No ritmo atual, fecha em'} {formatarReais(a.projecao)}{meta.meta == null ? '' : bate ? (acabou ? ': bateu a meta ✓' : ': bate a meta ✓') : `: ${acabou ? 'faltaram' : 'faltam'} ${formatarReais(meta.meta - a.projecao)} para a meta`}
        </span>
      )}
    </div>
  )
}

function Comparado({ titulo, valor, anterior, bom, p }: {
  titulo: 'Entradas' | 'Saídas'; valor: number; anterior: number | null; bom: 'sobe' | 'desce'; p: PainelMesBanco
}) {
  const passado = nomeMes(somarMeses(p.mes, -1))
  const acima = titulo === 'Saídas' ? textoAcimaDaMedia(p.acima_da_media) : ''
  return (
    <Cartao titulo={titulo} colunas={4} sub={`${maiuscula(nomeMes(p.mes))} x ${passado} · até o dia ${p.dia}`}>
      <Numero valor={<>{formatarReais(valor)} <Variacao pct={variacaoPct(valor, anterior)} bom={bom} /></>}
        detalhe={anterior == null ? `sem lançamentos em ${passado}` : `${passado}: ${formatarReais(anterior)}`} />
      {acima && <p className="text-sm"><strong className="text-erro">Acima da média:</strong> {acima}</p>}
      {titulo === 'Saídas' && <Fonte>O que já foi pago, sem a retirada dos sócios.{p.meses_media > 0 && ` Média ${p.meses_media === 1 ? 'do mês anterior' : `dos ${p.meses_media} meses anteriores`}, até o mesmo dia.`}</Fonte>}
    </Cartao>
  )
}

export default function VisaoMes({ hoje, financeiro }: { hoje: string; financeiro: boolean }) {
  const { dados: d, erro, recarregar } = useCarregar(() => carregarPainelMes(hoje, financeiro), `${hoje}|${financeiro}`)
  useAtualizar(recarregar)
  const p = d?.mes
  const mes = hoje.slice(0, 7)
  const retirada = d?.retirada ?? null
  // despesa e sócio separados; sem a retirada carregada não há saldo certo para mostrar (Tata 31/12)
  const saldo = p && retirada != null ? Math.round((p.entradas - p.saidas - retirada) * 100) / 100 : null
  const c = p?.clientes
  const relatorio = (aba: string) => `/admin/relatorios?mes=${mes}&aba=${aba}`
  return (
    <>
      <Estado erro={erro} erros={d?.erros} carregando={!d} />
      {d && (
        <div className="grid gap-4 lg:grid-cols-12">
          {financeiro && (
            <Cartao titulo={maiuscula(nomeMes(inicioMes(hoje)))} colunas={12} canto={<Ir para={`/admin/relatorios?mes=${mes}`}>Relatórios</Ir>}>
              <div className="grid gap-4 sm:grid-cols-4 items-start">
                {d.meta && <Faturado meta={d.meta} />}
                {p && (
                  <>
                    <Numero rotulo="A receber" valor={p.a_receber.total == null ? '—' : formatarReais(p.a_receber.total)}
                      detalhe={p.a_receber.total == null ? 'faturas ainda não geradas' : p.a_receber.atrasados > 0
                        ? <span className="text-erro font-semibold">{p.a_receber.atrasados} {p.a_receber.atrasados === 1 ? 'atrasado' : 'atrasados'}</span> : undefined} />
                  </>
                )}
              </div>
              {p && (
                <div className="grid gap-4 grid-cols-2 lg:grid-cols-4 items-start border-t border-borda pt-4">
                  <Numero rotulo="Recebido" valor={formatarReais(p.entradas)} />
                  <Numero rotulo="Despesas" valor={formatarReais(p.saidas)} detalhe="já pagas" />
                  <Numero rotulo="Sócios" valor={retirada == null ? '—' : formatarReais(retirada)} detalhe={<Ir para="/admin/retirada">Ver retirada</Ir>} />
                  <Numero rotulo="Saldo do mês" valor={saldo == null ? '—' : formatarReais(saldo)} detalhe="recebido − despesas − sócios"
                    cor={saldo != null && saldo < 0 ? 'text-erro' : ''} />
                </div>
              )}
            </Cartao>
          )}
          {financeiro && p && (
            <>
              <Comparado titulo="Entradas" valor={p.entradas} anterior={p.entradas_anterior} bom="sobe" p={p} />
              <Comparado titulo="Saídas" valor={p.saidas} anterior={p.saidas_anterior} bom="desce" p={p} />
            </>
          )}
          {c && (
            <Cartao titulo="Clientes" colunas={4} canto={<Ir para={relatorio('clientes')}>Ver</Ir>}>
              <div className="grid grid-cols-3 gap-3">
                <Numero rotulo="Novos" valor={c.novos ?? '—'} detalhe={c.novos == null ? 'sem mês anterior' : 'primeiro banho no mês'} />
                <Numero rotulo="Atendidos" valor={c.atendidos} detalhe="pelo menos 1 banho" />
                <Numero rotulo="Média por mês" valor={c.media ?? '—'}
                  detalhe={c.media == null ? 'sem mês anterior' : <>{c.meses_media === 1 ? 'mês anterior' : `últimos ${c.meses_media} meses`}{c.atendidos > c.media && <span className="text-verde font-semibold"> · ▲ acima</span>}</>} />
              </div>
            </Cartao>
          )}
          <nav aria-label="Mais do mês em Relatórios" className="lg:col-span-12 bg-white rounded-2xl border border-borda p-4 flex flex-wrap items-center gap-x-5 gap-y-1">
            <span className="text-suave">Em Relatórios:</span>
            {financeiro && <Link className="font-semibold min-h-11 inline-flex items-center" to={relatorio('resultados')}>Resultado por van</Link>}
            <Link className="font-semibold min-h-11 inline-flex items-center" to={relatorio('atendimentos')}>Serviços mais feitos</Link>
            <Link className="font-semibold min-h-11 inline-flex items-center" to={relatorio('equipe')}>Equipe</Link>
          </nav>
        </div>
      )}
    </>
  )
}
