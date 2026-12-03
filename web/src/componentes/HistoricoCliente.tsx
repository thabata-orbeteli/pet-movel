import { useEffect, useState } from 'react'
import { TAMANHO_HISTORICO, buscarLogCliente, buscarNomesHistorico, idsDoCliente } from '../dados/historico'
import { montarHistorico, type LinhaLog, type NomesHistorico } from '../lib/historico'
import { mensagemErro } from '../lib/erros'
import Botao from './Botao'

/** "Quem alterou o quê": registro de alterações do cliente, dos contatos, dos pets e dos preços próprios. Só admin. */
export default function HistoricoCliente({ clienteId }: { clienteId: string }) {
  const [linhas, setLinhas] = useState<LinhaLog[]>([])
  const [nomes, setNomes] = useState<NomesHistorico | null>(null)
  const [ids, setIds] = useState<string[]>([])
  const [temMais, setTemMais] = useState(false)
  const [carregando, setCarregando] = useState(true)
  const [erro, setErro] = useState<string | null>(null)

  useEffect(() => {
    let vivo = true
    ;(async () => {
      const atuais = await idsDoCliente(clienteId)
      const [pagina, n] = await Promise.all([buscarLogCliente(clienteId, atuais, 0), buscarNomesHistorico(clienteId)])
      if (!vivo) return
      setIds(atuais)
      setNomes(n)
      setLinhas(pagina)
      setTemMais(pagina.length === TAMANHO_HISTORICO)
      setErro(null)
    })()
      .catch((e) => vivo && setErro(e instanceof Error ? e.message : mensagemErro(null)))
      .finally(() => vivo && setCarregando(false))
    return () => {
      vivo = false
    }
  }, [clienteId])

  async function verMais() {
    setCarregando(true)
    try {
      const pagina = await buscarLogCliente(clienteId, ids, linhas.length)
      setLinhas((l) => [...l, ...pagina])
      setTemMais(pagina.length === TAMANHO_HISTORICO)
      setErro(null)
    } catch (e) {
      setErro((e as Error).message)
    } finally {
      setCarregando(false)
    }
  }

  const entradas = nomes ? montarHistorico(linhas, nomes) : []

  return (
    <section className="bg-white rounded-2xl border border-borda p-4 flex flex-col gap-3 mt-4" aria-labelledby="titulo-historico">
      <h2 id="titulo-historico" className="text-xl font-bold">Quem alterou o quê</h2>
      {erro && <p role="alert" className="rounded-xl bg-aviso p-3 text-erro">{erro}</p>}
      {carregando && linhas.length === 0 && !erro && <p className="text-suave">Carregando…</p>}
      {!carregando && !erro && entradas.length === 0 && <p className="text-suave">Nenhuma alteração registrada ainda.</p>}
      {entradas.length > 0 && (
        <ul className="flex flex-col divide-y divide-borda">
          {entradas.map((e) => (
            <li key={e.chave} className="py-2 text-sm">
              <span className="block text-suave">{e.quandoTexto}</span>
              <span>{e.frase}</span>
            </li>
          ))}
        </ul>
      )}
      {temMais && (
        <Botao variante="secundario" className="self-start" disabled={carregando} onClick={verMais}>
          {carregando ? 'Carregando…' : 'Ver mais'}
        </Botao>
      )}
    </section>
  )
}
