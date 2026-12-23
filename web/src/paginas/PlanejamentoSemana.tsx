// U58 · Visão da semana no Planejamento (só leitura): uma linha por van ativa, segunda a sábado.
import { Link, useSearchParams } from 'react-router'
import Botao from '../componentes/Botao'
import { useCarregar } from '../componentes/Carregavel'
import { carregarSemana } from '../dados/planejamento'
import { somarDias, tituloDia } from '../lib/planejamento'
import { hojeISO } from '../lib/prestadores'
import { COR_TIPO } from '../lib/coresCard'
import LegendaCores from '../componentes/LegendaCores'
import { useAtualizar } from '../lib/useAtualizar'
import { segundaDaSemana, textoContagem } from '../lib/visaoSemana'

export default function PlanejamentoSemana() {
  const [params, setParams] = useSearchParams()
  const hoje = hojeISO()
  const dia = /^\d{4}-\d{2}-\d{2}$/.test(params.get('dia') ?? '') ? params.get('dia')! : hoje
  const segunda = segundaDaSemana(dia)
  const semana = useCarregar(() => carregarSemana(segunda), segunda)
  useAtualizar(semana.recarregar) // feriado ou agenda mudados em outra tela ou celular (Thábata 23/12)
  const irPara = (d: string) => setParams({ dia: d })
  const dados = semana.dados
  const linkDia = (d: string) => (d === hoje ? '/admin' : `/admin?dia=${d}`)

  return (
    <div className="flex flex-col flex-1 min-w-0">
      <header className="bg-white border-b border-borda px-4 sm:px-6 py-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <Botao variante="secundario" className="min-w-11 px-0" aria-label="Semana anterior" onClick={() => irPara(somarDias(segunda, -7))}>‹</Botao>
          <div>
            <h1 className="font-titulo font-bold text-2xl uppercase leading-tight">Semana de {tituloDia(segunda)}</h1>
          </div>
          <Botao variante="secundario" className="min-w-11 px-0" aria-label="Próxima semana" onClick={() => irPara(somarDias(segunda, 7))}>›</Botao>
          {segundaDaSemana(hoje) !== segunda && <Botao variante="secundario" onClick={() => irPara(hoje)}>Esta semana</Botao>}
          {/* Tata 20/12: mesmo "Dia | Semana" da Agenda (saiu o botão "Ver o dia") */}
          <nav aria-label="Ver por" className="inline-flex rounded-xl border-2 border-borda overflow-hidden">
            <Link to={linkDia(dia)} className="min-h-10 px-4 bg-white font-semibold no-underline inline-flex items-center">Dia</Link>
            <span aria-current="page" className="min-h-10 px-4 bg-amarelo font-semibold inline-flex items-center">Semana</span>
          </nav>
        </div>
      </header>

      <LegendaCores className="px-4 sm:px-6 pt-2" />
      {semana.erro && <p role="alert" className="mx-4 sm:mx-6 mt-3 rounded-xl bg-aviso p-3 text-erro font-semibold">{semana.erro}</p>}
      {!dados && !semana.erro && <p className="p-4 text-suave">Carregando…</p>}

      {dados && (
        <div className="p-4 sm:px-6 overflow-x-auto">
          <table className="min-w-[48rem] w-full bg-white rounded-2xl border border-borda text-sm">
            <thead>
              <tr>
                <th scope="col" className="p-2 text-left">Van</th>
                {dados.dias.map((d) => (
                  <th key={d.data} scope="col" className={`p-1 text-left align-top ${d.data === hoje ? 'bg-amarelo/20' : ''}`}>
                    <Link to={linkDia(d.data)} className="min-h-11 flex flex-col justify-center px-1 font-bold" aria-label={`Abrir ${tituloDia(d.data)}`}>
                      {tituloDia(d.data)}
                    </Link>
                    {d.avisos.map((a) => (
                      <p key={a} className="rounded-lg bg-aviso text-amarelo-escuro px-2 py-1 font-semibold">{a}</p>
                    ))}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-borda">
              {dados.linhas.map((l) => (
                <tr key={l.van.id}>
                  <th scope="row" className="p-2 text-left whitespace-nowrap">{l.van.nome}</th>
                  {l.celulas.map((c, i) => (
                    <td key={dados.dias[i].data} className="p-2 align-top">
                      <Link to={linkDia(dados.dias[i].data)} className={`no-underline whitespace-nowrap ${c.clientes === 0 ? 'text-suave' : 'font-semibold'}`}>
                        {textoContagem(c)}
                      </Link>
                      {c.lista.length > 0 && (
                        <ul className="mt-1 flex flex-col gap-1" aria-label={`Clientes da ${l.van.nome} em ${tituloDia(dados.dias[i].data)}`}>
                          {c.lista.map((x) => (
                            <li key={x.id} className={`rounded-md border px-1.5 py-0.5 text-xs leading-tight break-words ${COR_TIPO[x.tipo].fundo}`}
                              title={x.nome}>
                              {x.nome}
                            </li>
                          ))}
                        </ul>
                      )}
                    </td>
                  ))}
                </tr>
              ))}
              <tr className="font-bold">
                <th scope="row" className="p-2 text-left">Total</th>
                {dados.dias.map((d) => (
                  <td key={d.data} className="p-2 whitespace-nowrap">{textoContagem(d.total)}</td>
                ))}
              </tr>
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}
