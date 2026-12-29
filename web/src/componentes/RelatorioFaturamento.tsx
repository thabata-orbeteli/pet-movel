import { useState } from 'react'
import { Link } from 'react-router'
import { atualizarFaturas } from '../dados/fechamento'
import { carregarFaturamentoClientes, type SituacaoCliente } from '../dados/relatorios'
import { nomeEmpresa } from '../lib/empresa'
import {
  abasFaturamento, faltaPreco, FILTROS_FATURAMENTO, filtrarFaturamento, mesEPosicao, nomeComEndereco, ordenarFaturamento, pdfFaturamento, textoSituacao, totaisFaturamento,
  type ColunaFaturamento, type FiltroFaturamento,
} from '../lib/faturamentoClientes'
import { inicioMes, rotuloMes, somarMeses } from '../lib/fechamento'
import { formatarReais } from '../lib/formatos'
import { baixarArquivo, nomeArquivo } from '../lib/planilha'
import { variacao } from '../lib/relatorios'
import { hojeSP } from '../lib/van'
import { Filtros } from './Abas'
import Botao from './Botao'
import BotaoPlanilha from './BotaoPlanilha'
import { useCarregar } from './Carregavel'

const TITULO = 'Faturamento por cliente'
const COR: Record<SituacaoCliente, string> = {
  pago: 'bg-verde-fundo text-verde', parte: 'bg-laranja-fundo text-laranja',
  aberto: 'bg-vermelho-fundo text-vermelho', sem_fatura: 'bg-neutro-fundo text-suave',
}

/**
 * Quanto cada cliente gastou no mês e se já pagou, do maior para o menor (Tata 21/12). Baixa em Excel ou PDF em
 * qualquer dia: o arquivo sai com a posição daquele dia. Antes de ler, deixa as faturas do mês em dia (como o Fechamento).
 */
export default function RelatorioFaturamento({ mes }: { mes: string }) {
  const hoje = hojeSP()
  const { dados, erro } = useCarregar(async () => {
    const aviso = await atualizarFaturas(mes, inicioMes(hoje))
    const [atual, anterior] = await Promise.all([carregarFaturamentoClientes(mes), carregarFaturamentoClientes(somarMeses(mes, -1))])
    return { atual, anterior, aviso }
  }, mes)
  const d = dados?.atual.mes === mes ? dados : null
  const lista = d?.atual.clientes ?? []
  const [escolhido, setEscolhido] = useState<FiltroFaturamento>('todos')
  // filtro com 0 some (padrão das telas); se o escolhido ficou vazio ao trocar de mês, volta para Todos
  const filtro = filtrarFaturamento(lista, escolhido).length > 0 ? escolhido : 'todos'
  const [ordem, setOrdem] = useState<{ coluna: ColunaFaturamento; crescente: boolean }>({ coluna: 'valor', crescente: false })
  // a tabela e os arquivos seguem o filtro e a ordem; os números do alto são sempre do mês inteiro
  const visiveis = ordenarFaturamento(filtrarFaturamento(lista, filtro), ordem.coluna, ordem.crescente)
  const t = totaisFaturamento(lista)
  const a = d && d.anterior.clientes.length > 0 ? totaisFaturamento(d.anterior.clientes) : null
  const mesAnterior = rotuloMes(somarMeses(mes, -1)).split(' ')[0]
  const numeros: [string, string, number, number | null][] = [
    ['Faturamento', formatarReais(t.faturamento), t.faturamento, a && a.faturamento],
    ['Clientes atendidos', String(t.clientes), t.clientes, a && a.clientes],
    ['Já pagaram', `${t.pagos} de ${t.clientes}`, t.pagos, a && a.pagos],
    ['Falta receber', formatarReais(t.emAberto), t.emAberto, a && a.emAberto],
  ]

  // tocar na coluna que já está escolhida inverte; na outra, começa por A→Z ou pelo maior valor
  const ordenar = (coluna: ColunaFaturamento) =>
    setOrdem((o) => ({ coluna, crescente: o.coluna === coluna ? !o.crescente : coluna === 'nome' }))
  const tituloOrdem = (coluna: ColunaFaturamento, texto: string, classe = '') => {
    const ativa = ordem.coluna === coluna
    return (
      <th className={`py-1 pr-3 ${classe}`} aria-sort={ativa ? (ordem.crescente ? 'ascending' : 'descending') : 'none'}>
        <button type="button" className="min-h-11 font-semibold whitespace-nowrap" onClick={() => ordenar(coluna)}>
          {texto} <span aria-hidden="true" className={ativa ? '' : 'text-suave'}>{ativa ? (ordem.crescente ? '▲' : '▼') : '↕'}</span>
        </button>
      </th>
    )
  }

  function baixarPdf() {
    const arquivo = nomeArquivo(`Relatório ${TITULO}`, mesEPosicao(mes, hoje, filtro)).replace(/\.xlsx$/, '.pdf')
    baixarArquivo(arquivo, pdfFaturamento(visiveis, mes, hoje, nomeEmpresa(), filtro), 'application/pdf')
  }

  return (
    <section aria-labelledby="sec-faturamento-cliente" className="bg-white rounded-2xl border border-borda p-4 flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="sec-faturamento-cliente" className="font-titulo font-bold text-2xl uppercase">{TITULO} · {rotuloMes(mes).split(' ')[0]}</h2>
        {lista.length > 0 && (
          <div className="flex flex-wrap gap-2">
            <Botao variante="secundario" className="text-sm" aria-label={`Baixar PDF: Relatório ${TITULO}`} onClick={baixarPdf}>Baixar PDF</Botao>
            <BotaoPlanilha relatorio={`Relatório ${TITULO}`} mes={mesEPosicao(mes, hoje, filtro)} abas={() => abasFaturamento(visiveis, hoje, filtro)} />
          </div>
        )}
      </div>
      {erro && <p role="alert" className="text-erro font-semibold">{erro}</p>}
      {!d && !erro && <p>Carregando…</p>}
      {d?.aviso && <p role="status" className="rounded-lg bg-aviso p-3 font-bold">Faturas não atualizadas: {d.aviso}</p>}
      {d && lista.length === 0 && <p className="text-suave">Nenhum atendimento finalizado no mês.</p>}
      {lista.length > 0 && (
        <>
          <ul className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            {numeros.map(([rotulo, texto, atual, anterior]) => {
              const v = variacao(atual, anterior)
              return (
                <li key={rotulo} aria-label={rotulo} className="rounded-xl border border-borda p-3 flex flex-col gap-1">
                  <span className="text-sm text-suave">{rotulo}</span>
                  <span className="text-2xl font-bold">{texto}</span>
                  <span className="text-sm text-suave">{v ? `${v.texto} vs ${mesAnterior}` : 'sem comparação'}</span>
                </li>
              )
            })}
          </ul>
          <Filtros rotulo="Quem entra no relatório" atual={filtro} onTrocar={setEscolhido}
            opcoes={FILTROS_FATURAMENTO.map(([f, rotulo]) => [f, rotulo, filtrarFaturamento(lista, f).length] as const)
              .filter(([f, , n]) => f === 'todos' || n > 0).map(([f, rotulo, n]) => [f, `${rotulo} · ${n}`] as const)} />
          <div className="overflow-x-auto rolagem">
            <table className="w-full text-sm" aria-label={TITULO}>
              <thead>
                <tr className="text-left border-b border-borda">
                  {tituloOrdem('nome', 'Cliente')}
                  {tituloOrdem('valor', 'Valor no mês', 'text-right')}
                  <th className="py-2 pr-3">Situação</th>
                  <th className="py-2 pr-3 text-right whitespace-nowrap hidden sm:table-cell">Falta pagar</th>
                </tr>
              </thead>
              <tbody>
                {visiveis.map((l) => (
                  <tr key={l.cliente_id} className="border-b border-borda">
                    <th scope="row" className="py-2 pr-3 text-left">
                      <Link className="underline" to={`/admin/clientes/${l.cliente_id}`}>{nomeComEndereco(l)}</Link>
                      {l.sem_preco > 0 && <span className="block text-xs font-normal text-erro">{l.sem_preco === 1 ? '1 serviço sem preço' : `${l.sem_preco} serviços sem preço`}</span>}
                    </th>
                    <td className="py-2 pr-3 text-right whitespace-nowrap">{formatarReais(l.valor)}</td>
                    <td className="py-2 pr-3">
                      <span className={`px-2 py-0.5 rounded-full font-semibold whitespace-nowrap ${faltaPreco(l) ? 'bg-laranja-fundo text-laranja' : COR[l.situacao]}`}>{textoSituacao(l)}</span>
                      {/* no celular, o que falta fica embaixo da situação, para caber sem rolar de lado */}
                      {!!l.em_aberto && <span className="block sm:hidden text-xs mt-1">falta {formatarReais(l.em_aberto)}</span>}
                    </td>
                    <td className="py-2 pr-3 text-right whitespace-nowrap hidden sm:table-cell">{l.em_aberto ? formatarReais(l.em_aberto) : '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="text-sm text-suave">
            Serviços finalizados no mês, sem descontos nem acréscimos da fatura. “Falta pagar” inclui meses anteriores. Toque em Cliente ou em Valor no mês para mudar a ordem. O arquivo baixado sai com o filtro e a ordem escolhidos e a situação de hoje.
          </p>
        </>
      )}
    </section>
  )
}
