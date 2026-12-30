import { useState } from 'react'
import { carregarNfDoMes, type LinhaNf } from '../dados/relatorios'
import { carregarWhatsApps } from '../dados/semana'
import { linkWhatsApp } from '../lib/cobranca'
import { inicioMes, rotuloMes } from '../lib/fechamento'
import { formatarReais } from '../lib/formatos'
import { nomeArquivo, baixarPlanilha } from '../lib/planilha'
import { somarDiasData as somarDias } from '../lib/pontoAdmin'
import { abasNf, textoNf } from '../lib/relatorios'
import { hojeSP } from '../lib/van'
import Botao from './Botao'
import { useCarregar } from './Carregavel'
import ComoCalcula from './ComoCalcula'
import SeletorMes from './SeletorMes'

const ddmm = (d: string) => `${d.slice(8, 10)}/${d.slice(5, 7)}`

/** Nota do mês de cada prestador (U86): era o relatório "NF do mês"; fica no fim de Prestadores, para mandar o valor a eles. */
export default function NotaDoMesPrestadores() {
  const hoje = hojeSP()
  const [mes, setMes] = useState(inicioMes(hoje))
  const { dados, erro } = useCarregar(async () => {
    const [n, zap] = await Promise.all([carregarNfDoMes(mes), carregarWhatsApps()])
    return { n, zap }
  }, mes)
  const [copiado, setCopiado] = useState<string | null>(null)
  const [erroCopiar, setErroCopiar] = useState<string | null>(null)
  const n = dados?.n.mes === mes ? dados.n : null
  // semanas do mês já terminadas (sábado até hoje) sem ninguém pago
  const semAberto = (n?.semanas ?? []).filter((s) => s.pagas === 0 && somarDias(s.semana, 5) <= hoje)
  async function copiar(l: LinhaNf) {
    try {
      await navigator.clipboard.writeText(textoNf(l, rotuloMes(mes)))
      setCopiado(`${l.prestador_id}-${mes}`)
      setErroCopiar(null)
    } catch {
      setErroCopiar('Não deu para copiar. Tente de novo.')
    }
  }
  const partes = (l: LinhaNf) => [
    ...(l.semanas_pagas.length ? [
      `${l.semanas_pagas.length} ${l.semanas_pagas.length === 1 ? 'semana paga' : 'semanas pagas'}`,
      `semana ${formatarReais(l.semana)}`,
    ] : []),
    l.comissoes ? `comissões ${formatarReais(l.comissoes)}` : '',
    l.extra ? `extra ${formatarReais(l.extra)}` : '',
    l.correcoes ? `correções ${l.correcoes < 0 ? '− ' : '+ '}${formatarReais(Math.abs(l.correcoes))}` : '',
    l.ajuste ? `ajuste ${l.ajuste < 0 ? '− ' : '+ '}${formatarReais(Math.abs(l.ajuste))}` : '',
    l.ferias ? `férias ${formatarReais(l.ferias)}` : '',
  ].filter(Boolean).join(' · ')
  return (
    <section aria-labelledby="sec-nota-mes" className="bg-white rounded-2xl border border-borda p-4 flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="sec-nota-mes" className="font-titulo font-bold text-2xl uppercase">Nota do mês · {rotuloMes(mes).split(' ')[0]}</h2>
        <SeletorMes mes={mes} onTrocar={setMes} />
      </div>
      {(erro || erroCopiar) && <p role="alert" className="text-erro font-semibold">{erro ?? erroCopiar}</p>}
      {!n && !erro && <p>Carregando…</p>}
      {n && n.pessoas.length === 0 && <p className="text-suave">Nenhuma semana paga com sábado neste mês, nem férias.</p>}
      {n && n.pessoas.length > 0 && (
        <ul className="divide-y divide-borda" aria-label="Nota do mês por prestador">
          {n.pessoas.map((l) => {
            const zap = dados?.zap[l.prestador_id]
            return (
              <li key={l.prestador_id} className="py-2 flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
                <span className="flex-1 min-w-48">
                  <span className="font-semibold">{l.nome}</span>
                  <span className="block text-sm text-suave">{partes(l)}</span>
                </span>
                <span className="font-bold whitespace-nowrap">{formatarReais(l.total)}</span>
                {zap ? (
                  <a className="botao-secundario inline-flex items-center no-underline text-escuro!" aria-label={`Enviar para ${l.nome} pelo WhatsApp`}
                    href={linkWhatsApp(zap, textoNf(l, rotuloMes(mes)))} target="_blank" rel="noopener noreferrer">Enviar pelo WhatsApp</a>
                ) : (
                  <Botao variante="secundario" aria-label={`Copiar texto de ${l.nome}`} title="Sem WhatsApp no cadastro"
                    onClick={() => void copiar(l)}>{copiado === `${l.prestador_id}-${mes}` ? 'Copiado' : 'Copiar texto'}</Botao>
                )}
              </li>
            )
          })}
        </ul>
      )}
      {semAberto.length > 0 && (
        <p role="status" className="rounded-xl bg-aviso p-3 text-sm">
          Ainda sem ninguém pago: {semAberto.map((s) => `semana de ${ddmm(s.semana)} a ${ddmm(somarDias(s.semana, 5))}`).join(', ')}.
        </p>
      )}
      {n && n.pessoas.length > 0 && (
        <Botao variante="secundario" className="text-sm self-start" aria-label="Baixar planilha: Nota do mês"
          onClick={() => baixarPlanilha(nomeArquivo('Nota do mês dos prestadores', rotuloMes(mes)), abasNf(n))}>Baixar planilha</Botao>
      )}
      <p className="text-sm text-suave">Valor da nota de cada prestador: semanas pagas com sábado no mês e férias recebidas. Semana sem trabalho no sábado conta no mês em que foi paga. Vales não descontam.</p>
      <ComoCalcula>
        Semanas pagas com sábado no mês (a semana de 30/11 a 05/12 entra em dezembro; se ninguém
        trabalha no sábado, vale o mês em que cada um foi pago): diárias ou horas + todas as
        comissões (com o G) + extra + correções de ganho de semanas já pagas (no mês em que a semana que as recebeu foi
        paga) + ajuste à mão + reserva de férias usada (no mês do sábado da semana em que foi paga). Vales não descontam.
      </ComoCalcula>
    </section>
  )
}
