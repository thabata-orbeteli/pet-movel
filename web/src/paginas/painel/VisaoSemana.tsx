import { useCarregar } from '../../componentes/Carregavel'
import { Link } from 'react-router'
import EscalaSemana from '../../componentes/EscalaSemana'
import { carregarPainelSemana, type PainelSemana, type VagasBanco } from '../../dados/painelVisoes'
import { formatarCarga } from '../../lib/capacidade'
import { formatarReais } from '../../lib/formatos'
import { DIAS_SEMANA, canceladosDaSemana, faturadoSemana, topServicos, vagasDaSemana, variacaoPct, type CelulaVaga } from '../../lib/painel'
import { diasDaSemana, segundaDaSemana } from '../../lib/visaoSemana'
import { useAtualizar } from '../../lib/useAtualizar'
import { Cartao, Estado, Fonte, Ir, Linha, Numero, Variacao } from './partes'

const COR: Record<CelulaVaga['cor'], string> = {
  cheia: 'bg-verde-fundo text-verde', meia: 'bg-laranja-fundo text-laranja', vazia: 'bg-erro-fundo text-erro',
}

function Vagas({ v, segunda, hoje }: { v: VagasBanco; segunda: string; hoje: string }) {
  const s = vagasDaSemana({ ...v, datas: diasDaSemana(segunda), hoje })
  const livres = s.dias.map((d) => d.livres ?? -1)
  const maior = Math.max(...livres)
  return (
    <Cartao titulo="Vagas da semana" colunas={8} canto={<Ir para="/admin/semana">Ver a semana na agenda</Ir>}>
      <div className="overflow-x-auto">
        <table className="w-full text-xs sm:text-sm text-center">
          <thead>
            <tr>
              <th scope="col" className="py-2 sm:px-2 text-left font-semibold text-suave">Van</th>
              {s.dias.map((d, i) => (
                <th key={d.data} scope="col" className={`px-0.5 py-2 sm:px-2 font-semibold ${d.data === hoje ? 'text-escuro' : 'text-suave'}`}>
                  <Link className="no-underline text-inherit!" to={`/admin?dia=${d.data}`}>{DIAS_SEMANA[i + 1].slice(0, 3)} {Number(d.data.slice(8))}</Link>
                  {d.meio && !d.folga && <span className="block text-xs font-normal text-suave">meio exp.</span>}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {s.vans.map((van) => (
              <tr key={van.id} className="border-t border-borda">
                <th scope="row" className="py-2 sm:px-2 text-left whitespace-nowrap">{van.nome}</th>
                {van.celulas.map((c, i) => (
                  <td key={s.dias[i].data} className="px-0.5 py-1.5 sm:px-1.5">
                    {c == null ? <span className="text-suave" title={s.dias[i].folga ?? undefined}>folga</span>
                      : c.semEquipe && c.carga === 0 ? <span className="text-suave">sem equipe</span>
                        : <span className={`inline-block sm:min-w-16 rounded-lg px-1 sm:px-2 py-1 font-bold ${s.dias[i].feriado ? 'bg-fundo text-suave' : COR[c.cor]}`} title={s.dias[i].feriado ?? undefined}>{formatarCarga(c.carga)}/{c.limite}</span>}
                  </td>
                ))}
              </tr>
            ))}
            <tr className="border-t border-borda">
              <th scope="row" className="py-2 sm:px-2 text-left">Livres</th>
              {s.dias.map((d) => (
                <td key={d.data} className={`p-2 ${d.livres != null && d.livres === maior && maior > 0 ? 'font-bold text-erro' : ''}`}>{d.feriado ? <span className="text-suave" title={d.feriado}>feriado</span> : d.livres ?? '—'}</td>
              ))}
            </tr>
          </tbody>
        </table>
      </div>
      <Fonte>Procedimentos agendados ÷ limite de cada van (tosa conta 2). Pode passar do limite: é só a referência. Vermelho = menos de 40% ocupado, dia bom para encaixar avulsos. Feriado não entra nas livres, mas dá para agendar. Meio expediente: metade do limite. “Livres” soma as vans.</Fonte>
    </Cartao>
  )
}

function Encaixar({ d }: { d: PainelSemana }) {
  const e = d.encaixar
  if (!e) return null
  const nada = !e.pedidos && !e.mensais && !e.voltam
  return (
    <Cartao titulo="Para encaixar" colunas={4} canto={<Ir para="/admin/encaixar">Pendências</Ir>}>
      {nada ? <p className="text-verde font-semibold">Ninguém esperando dia ✓</p> : (
        <ul>
          {e.pedidos > 0 && <Linha n={e.pedidos} titulo="Pendências" />}
          {e.mensais > 0 && <Linha n={e.mensais} titulo="Mensais sem dia fixo" detalhe="sem banho marcado neste mês" />}
          {e.voltam > 0 && <Linha n={e.voltam} titulo={e.voltam === 1 ? 'Cliente volta de viagem nesta semana' : 'Clientes voltam de viagem nesta semana'} />}
        </ul>
      )}
      <Fonte>Em Pendências cada um já vem com a sugestão de dia e van.</Fonte>
    </Cartao>
  )
}

export default function VisaoSemana({ hoje, financeiro }: { hoje: string; financeiro: boolean }) {
  const segunda = segundaDaSemana(hoje)
  const { dados: d, erro, recarregar } = useCarregar(() => carregarPainelSemana(segunda, hoje, financeiro), `${hoje}|${financeiro}`)
  useAtualizar(recarregar)
  const atendimentos = d?.vagas?.atendimentos
  const top = topServicos(atendimentos ?? [])
  const cancelados = canceladosDaSemana(atendimentos ?? [])
  const fat = d?.metas ? faturadoSemana(d.metas, segunda, hoje) : null
  return (
    <>
      <Estado erro={erro} erros={d?.erros} carregando={!d} />
      {d && (
        <div className="grid gap-4 lg:grid-cols-12">
          {d.vagas && <Vagas v={d.vagas} segunda={segunda} hoje={hoje} />}
          <Encaixar d={d} />
          <Cartao titulo="Escala da semana" colunas={12} canto={<Ir para="/admin/prestadores/escala">Dias de costume</Ir>}>
            <EscalaSemana hoje={hoje} financeiro={financeiro} onMudou={recarregar} linkCostume="/admin/prestadores/escala" />
          </Cartao>
          {atendimentos && (
            <>
              <Cartao titulo="Top serviços" colunas={4} canto={<Ir para={`/admin/relatorios?mes=${hoje.slice(0, 7)}&aba=atendimentos`}>Relatórios</Ir>}>
                {top.length === 0 ? <p className="text-suave">Nenhum serviço feito nesta semana ainda.</p> : (
                  <ul className="divide-y divide-borda">
                    {top.map((t) => <li key={t.nome} className="py-2 flex justify-between gap-3"><span>{t.nome}</span><strong>{t.n}</strong></li>)}
                  </ul>
                )}
              </Cartao>
              <Cartao titulo="Cancelados na semana" colunas={4} canto={<Ir para="/admin/semana">Ver</Ir>}>
                <Numero valor={cancelados.total} detalhe={cancelados.texto || 'nenhum cancelamento'} />
                <Fonte>Só o que caiu no próprio dia. O que sai da agenda antes não conta.</Fonte>
              </Cartao>
            </>
          )}
          {fat && (
            <Cartao titulo="Faturado na semana" colunas={4}>
              <Numero valor={<>{formatarReais(fat.atual)} <Variacao pct={variacaoPct(fat.atual, fat.passadaAteAqui)} bom="sobe" /></>}
                detalhe={`semana passada até o mesmo dia: ${formatarReais(fat.passadaAteAqui)}`} />
              <Fonte>Semana passada inteira: {formatarReais(fat.passada)}.</Fonte>
            </Cartao>
          )}
        </div>
      )}
    </>
  )
}
