import { useState } from 'react'
import Botao from './Botao'
import { useCarregar } from './Carregavel'
import { carregarTemposReais, mudarLimiteVan } from '../dados/capacidade'

/**
 * U90 (Tata 21/12): o que o app aprendeu com os toques da van e o ponto. Com 20 dias ou mais de dados, sugere o
 * limite de pets por van e por dupla; nada muda sozinho: o Carlos aceita por van ("Usar").
 */
export default function TemposReais({ className }: { className: string }) {
  const { dados: t, erro: erroCarga, recarregar } = useCarregar(carregarTemposReais)
  const [erro, setErro] = useState<string | null>(null)

  async function usar(vanId: string, limite: number | null) {
    setErro(null)
    try {
      await mudarLimiteVan(vanId, limite)
      recarregar()
    } catch (x) {
      setErro((x as Error).message)
    }
  }

  return (
    <section className={className} aria-labelledby="sec-tempos">
      <h2 id="sec-tempos" className="text-2xl font-bold">Tempos reais</h2>
      <p className="text-sm text-suave">
        Vem dos toques da van (No local, Iniciado, Finalizado) e do ponto. Com {t?.dias_minimo ?? 20} dias de dados, o app sugere
        quantos pets cada van e cada dupla dão conta. Nada muda sozinho.
      </p>
      {erro && <p role="alert" className="text-erro">{erro}</p>}
      {erroCarga && <p className="text-sm text-suave">Não deu para ler os tempos agora ({erroCarga}).</p>}
      {t && (
        <>
          <div className="overflow-x-auto rolagem">
            <table className="w-full border-collapse text-sm" aria-label="Limite por van">
              <thead>
                <tr className="text-left text-suave">
                  <th className="py-1 pr-2">Van</th><th className="py-1 px-1 text-right">Dias</th>
                  <th className="py-1 px-1 text-right">Pets por dia</th><th className="py-1 px-1 text-right">Turno usado</th>
                  <th className="py-1 px-1 text-right">Sugerido</th><th className="py-1 pl-2">Limite da van</th>
                </tr>
              </thead>
              <tbody>
                {t.vans.map((v) => (
                  <tr key={v.van_id} className="border-t border-borda">
                    <td className="py-1 pr-2 font-semibold">{v.van}</td>
                    <td className="py-1 px-1 text-right">{v.dias} de {t.dias_minimo}</td>
                    <td className="py-1 px-1 text-right">{v.carga_media == null ? '—' : String(v.carga_media).replace('.', ',')}</td>
                    <td className="py-1 px-1 text-right">{v.uso_medio == null ? '—' : `${v.uso_medio}%`}</td>
                    <td className="py-1 px-1 text-right">{v.limite_sugerido ?? '—'}</td>
                    <td className="py-1 pl-2">
                      <span className="flex flex-wrap items-center gap-2">
                        {v.limite_pets ?? 'o da empresa'}
                        {v.limite_sugerido != null && v.limite_sugerido !== v.limite_pets && (
                          <Botao variante="secundario" onClick={() => usar(v.van_id, v.limite_sugerido)}>Usar {v.limite_sugerido}</Botao>
                        )}
                        {v.limite_pets != null && (
                          <Botao variante="discreto" onClick={() => usar(v.van_id, null)}>Usar o da empresa</Botao>
                        )}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {t.duplas.length > 0 && (
            <details>
              <summary className="min-h-11 flex items-center cursor-pointer font-semibold">Por dupla ({t.duplas.length})</summary>
              <ul className="list-none m-0 p-0 text-sm flex flex-col gap-1">
                {t.duplas.map((d) => (
                  <li key={d.dupla}>
                    <span className="font-semibold">{d.nomes}</span>
                    <span className="text-suave"> · {d.dias} de {t.dias_minimo} dias
                      {d.limite_sugerido != null && ` · costuma dar conta de ${d.limite_sugerido}`}</span>
                  </li>
                ))}
              </ul>
              <p className="text-xs text-suave">A Agenda avisa "Cabe mais 1 pet" quando a van chega ao limite e a dupla do dia costuma render mais.</p>
            </details>
          )}
          <details>
            <summary className="min-h-11 flex items-center cursor-pointer font-semibold">Tempo por serviço e deslocamento</summary>
            <p className="text-sm">
              Deslocamento entre paradas: {t.deslocamento?.minutos != null ? `${t.deslocamento.minutos} min em média (${t.deslocamento.n} trechos)` : 'ainda sem dados'}.
            </p>
            {t.servicos.length === 0 ? <p className="text-sm text-suave">Ainda sem atendimentos finalizados com os toques.</p> : (
              <ul className="list-none m-0 p-0 text-sm flex flex-col gap-1">
                {t.servicos.map((s) => (
                  <li key={`${s.servico}-${s.porte}`}>{s.servico} · porte {s.porte ?? '—'}: <b>{s.minutos} min</b> <span className="text-suave">({s.n} atendimentos de um pet)</span></li>
                ))}
              </ul>
            )}
          </details>
        </>
      )}
    </section>
  )
}
