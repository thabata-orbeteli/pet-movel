// U62: viagem do cliente fixo. O Carlos anota ida e volta; os agendados da ida até a véspera da volta são cancelados
// (a vaga fica livre) e a agenda fixa não cria dias nesse período. Remover devolve os dias.
import { useEffect, useState, type FormEvent } from 'react'
import Botao from './Botao'
import { useCarregar } from './Carregavel'
import { agendadosNaViagem, listarViagens, registrarViagem, removerViagem } from '../dados/agendaFixa'
import { formatarData } from '../lib/precos'
import { hojeISO } from '../lib/prestadores'
import { textoCancelados, validarViagem, viagensAtuais } from '../lib/viagem'

export default function ViagensCliente({ clienteId }: { clienteId: string }) {
  const hoje = hojeISO()
  const viagens = useCarregar(() => listarViagens(clienteId), clienteId)
  const [aberto, setAberto] = useState(false)
  const [ida, setIda] = useState('')
  const [volta, setVolta] = useState('')
  const [obs, setObs] = useState('')
  const [removendo, setRemovendo] = useState<string | null>(null)
  const [erro, setErro] = useState<string | null>(null)
  const [aviso, setAviso] = useState<string | null>(null)
  const [salvando, setSalvando] = useState(false)

  const lista = viagensAtuais(viagens.dados ?? [], hoje)

  // QA 16/12: antes de anotar, mostra quais agendados a viagem vai cancelar
  const [vaiCancelar, setVaiCancelar] = useState<string[] | null>(null)
  useEffect(() => {
    setVaiCancelar(null)
    if (!aberto || !ida || !volta || volta <= ida) return
    let vivo = true
    agendadosNaViagem(clienteId, ida, volta).then((d) => vivo && setVaiCancelar(d), () => {})
    return () => { vivo = false }
  }, [aberto, clienteId, ida, volta])

  async function anotar(e: FormEvent) {
    e.preventDefault()
    const msg = validarViagem(ida, volta, hoje)
    if (msg) return setErro(msg)
    setSalvando(true)
    setErro(null)
    try {
      const n = await registrarViagem(clienteId, ida, volta, obs)
      setAviso(`Viagem anotada de ${formatarData(ida)} a ${formatarData(volta)}. ${textoCancelados(n)}`)
      setAberto(false)
      setIda('')
      setVolta('')
      setObs('')
      viagens.recarregar()
    } catch (x) {
      setErro((x as Error).message)
    } finally {
      setSalvando(false)
    }
  }

  async function remover(id: string) {
    setSalvando(true)
    setErro(null)
    try {
      const n = await removerViagem(id)
      setAviso(n === 1 ? 'Viagem removida: 1 dia voltou para a agenda.' : `Viagem removida: ${n} dias voltaram para a agenda.`)
      setRemovendo(null)
      viagens.recarregar()
    } catch (x) {
      setErro((x as Error).message)
    } finally {
      setSalvando(false)
    }
  }

  return (
    <section className="bg-white rounded-2xl border border-borda p-4 flex flex-col gap-3 mt-4" aria-labelledby="titulo-viagens">
      <h2 id="titulo-viagens" className="text-xl font-bold">Viagens</h2>
      <p className="text-sm text-suave">
        Sem atendimento da ida até a véspera da volta; no dia da volta já tem banho. Os agendados do período são cancelados e a vaga fica livre.
      </p>
      {viagens.erro && <p role="alert" className="rounded-xl bg-aviso p-3 text-erro">{viagens.erro}</p>}
      {aviso && <p role="status" className="rounded-xl bg-aviso border border-amarelo p-3 font-semibold">{aviso}</p>}
      {erro && !aberto && <p role="alert" className="text-erro font-semibold">{erro}</p>}
      {viagens.dados && lista.length === 0 && !aberto && <p className="text-suave">Nenhuma viagem anotada.</p>}
      <ul className="flex flex-col gap-2">
        {lista.map((v) => (
          <li key={v.id} aria-label={`Viagem de ${formatarData(v.ida)} a ${formatarData(v.volta)}`}
            className="rounded-xl border border-borda p-3 bg-fundo flex flex-col gap-2">
            <p>
              <span className="font-semibold">{formatarData(v.ida)} a {formatarData(v.volta)}</span>
              {v.ida <= hoje && <span className="ml-2 rounded-lg bg-aviso px-2 text-sm">viajando</span>}
              {v.observacao && <span className="block text-sm text-suave">{v.observacao}</span>}
            </p>
            {removendo === v.id ? (
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-sm">Remover a viagem? Os dias voltam para a agenda.</span>
                <Botao variante="secundario" onClick={() => setRemovendo(null)}>Voltar</Botao>
                <Botao disabled={salvando} onClick={() => void remover(v.id)}>{salvando ? 'Removendo…' : 'Remover'}</Botao>
              </div>
            ) : (
              <Botao variante="secundario" className="self-start" onClick={() => { setAviso(null); setRemovendo(v.id) }}>
                Remover viagem
              </Botao>
            )}
          </li>
        ))}
      </ul>
      {aberto ? (
        <form noValidate onSubmit={anotar} aria-label="Anotar viagem" className="rounded-xl border-2 border-amarelo p-3 flex flex-col gap-3">
          {erro && <p role="alert" className="text-erro font-semibold">{erro}</p>}
          <div className="grid grid-cols-2 gap-3 sm:max-w-md">
            <label className="flex flex-col gap-1 font-semibold">
              Ida
              <input type="date" className="campo" value={ida} onChange={(e) => setIda(e.target.value)} />
            </label>
            <label className="flex flex-col gap-1 font-semibold">
              Volta
              <input type="date" className="campo" min={ida || undefined} value={volta} onChange={(e) => setVolta(e.target.value)} />
            </label>
          </div>
          <label className="flex flex-col gap-1 font-semibold">
            Observação (opcional)
            <input className="campo" maxLength={200} value={obs} onChange={(e) => setObs(e.target.value)} />
          </label>
          {vaiCancelar && (
            <p role="note" className={vaiCancelar.length ? 'rounded-xl bg-aviso p-2 font-semibold' : 'text-sm text-suave'}>
              {vaiCancelar.length === 0 ? 'Nenhum atendimento agendado nesse período.'
                : `Vai cancelar ${vaiCancelar.length === 1 ? '1 atendimento' : `${vaiCancelar.length} atendimentos`}: ${vaiCancelar.map((d) => formatarData(d).slice(0, 5)).join(', ')}.`}
            </p>
          )}
          <div className="flex gap-2 justify-end">
            <Botao variante="secundario" onClick={() => { setAberto(false); setErro(null) }}>Voltar</Botao>
            <Botao type="submit" disabled={salvando}>{salvando ? 'Salvando…' : 'Anotar viagem'}</Botao>
          </div>
        </form>
      ) : (
        <Botao variante="secundario" className="self-start" onClick={() => { setAviso(null); setErro(null); setAberto(true) }}>
          + Anotar viagem
        </Botao>
      )}
    </section>
  )
}
