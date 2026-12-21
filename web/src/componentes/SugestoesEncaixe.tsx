import { useEffect, useState } from 'react'
import Botao from './Botao'
import { carregarSugestoesEncaixe, type DadosSugestao } from '../dados/capacidade'
import { diaCurto } from '../lib/agendaTela'
import { cargaItens, formatarCarga, sugerirEncaixe } from '../lib/capacidade'

/**
 * U82: até 3 sugestões (dia + van) para encaixar o cliente, da mais próxima para a menos, só onde cabe no limite.
 * "Encaixar aí" só preenche o dia e a van do formulário; nada grava sem o Carlos confirmar.
 * `soNoDia`: atendimento avulso, que já é de um dia (sugere só a van).
 */
export default function SugestoesEncaixe({ clienteId, inicio, soNoDia, linhas, onEscolher }: {
  clienteId: string
  inicio: string
  soNoDia?: boolean
  linhas: { pet: string | null; servico: string | null }[]
  onEscolher: (data: string, vanId: string) => void
}) {
  const [dados, setDados] = useState<DadosSugestao | null>(null)
  const [erro, setErro] = useState<string | null>(null)

  useEffect(() => {
    let vivo = true
    setDados(null)
    setErro(null)
    carregarSugestoesEncaixe(clienteId, inicio, soNoDia ? 1 : 14).then(
      (d) => vivo && setDados(d),
      (e: Error) => vivo && setErro(e.message),
    )
    return () => { vivo = false }
  }, [clienteId, inicio, soNoDia])

  if (erro) return <p className="text-sm text-suave">Sem sugestão de dia agora ({erro}).</p>
  if (!dados) return <p className="text-sm text-suave">Procurando um dia bom…</p>
  const nova = Math.max(cargaItens(linhas, dados.pesos), 1)
  const lista = sugerirEncaixe(dados.opcoes, dados.local, nova, dados.limite)

  return (
    <section aria-label="Sugestões de encaixe" className="flex flex-col gap-1">
      <span className="font-semibold">Sugestões</span>
      {lista.length === 0 && (
        <p className="text-sm text-suave">
          Nenhuma van com vaga {soNoDia ? 'neste dia' : 'nos próximos 14 dias'} (limite de {dados.limite} pets por van).
        </p>
      )}
      <ul className="list-none m-0 p-0 flex flex-col gap-1">
        {lista.map((s) => (
          <li key={`${s.data}-${s.vanId}`} className="flex flex-wrap items-center justify-between gap-2 text-sm border-b border-borda py-1">
            <span>
              <span className="font-semibold">{soNoDia ? s.vanNome : `${diaCurto(s.data)} · ${s.vanNome}`}</span>
              {' '}<span className="text-suave">· {s.motivo} · fica {formatarCarga(s.cargaDepois)} de {dados.limite}</span>
            </span>
            <Botao variante="secundario" aria-label={`Encaixar aí: ${diaCurto(s.data)} ${s.vanNome}`} onClick={() => onEscolher(s.data, s.vanId)}>
              Encaixar aí
            </Botao>
          </li>
        ))}
      </ul>
    </section>
  )
}
