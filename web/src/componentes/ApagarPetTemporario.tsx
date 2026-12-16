import { useState } from 'react'
import Botao from './Botao'
import ListaBusca from './ListaBusca'
import { useCarregar } from './Carregavel'
import { juntarPets, listarPets, previaJuntarPets } from '../dados/pets'
import { excluirRegistro, lerModoTeste, previaExclusao } from '../dados/faseTestes'

/**
 * TEMPORÁRIO (Thábata 16/12): depois de juntar cadastros repetidos, apagar o pet que sobrou ("Pet 1" da importação),
 * passando antes tudo dele (atendimentos, agenda fixa, preços) para o pet de verdade.
 * Só aparece enquanto a Fase de testes está ligada (empresa.modo_teste); some sozinho quando ela é encerrada.
 * Para tirar de vez: apagar este arquivo e a linha <ApagarPetTemporario> em ClienteEditar.tsx.
 */
export default function ApagarPetTemporario({ clienteId }: { clienteId: string }) {
  const modoTeste = useCarregar(lerModoTeste)
  const pets = useCarregar(() => listarPets(clienteId))
  const [escolhido, setEscolhido] = useState<string | null>(null)
  const [destino, setDestino] = useState<string | null>(null)
  const [erro, setErro] = useState<string | null>(null)
  const [trabalhando, setTrabalhando] = useState(false)
  if (modoTeste.dados !== true || !pets.dados?.length) return null
  const lista = pets.dados
  const sai = lista.find((p) => p.id === escolhido)
  const fica = lista.find((p) => p.id === destino)
  const outros = lista.filter((p) => p.id !== escolhido)

  async function executar(acao: () => Promise<string | null>) {
    setErro(null)
    setTrabalhando(true)
    try {
      const pergunta = await acao()
      if (pergunta === null) { setTrabalhando(false); return }
      window.location.reload()
    } catch (x) {
      setErro((x as Error).message)
      setTrabalhando(false)
    }
  }
  const passarTudo = () => executar(async () => {
    if (!sai || !fica) return null
    const n = await previaJuntarPets(fica.id, sai.id)
    const texto = `Passar tudo de ${sai.nome} para ${fica.nome} e apagar ${sai.nome}?\n\n` +
      `Vai para ${fica.nome}: ${n.atendimentos} atendimento(s), ${n.agenda_fixa} agenda(s) fixa(s), ${n.precos} preço(s).\n\nNão dá para desfazer.`
    if (!window.confirm(texto)) return null
    await juntarPets(fica.id, sai.id)
    return 'ok'
  })
  const soApagar = () => executar(async () => {
    if (!sai) return null
    const previa = await previaExclusao('pet', sai.id)
    const junto = previa.filter((p) => p.tabela !== 'pet' && p.quantidade > 0).map((p) => `${p.quantidade} ${p.rotulo}`)
    const texto = `Apagar o pet ${sai.nome}?` + (junto.length ? `\n\nVai junto: ${junto.join(', ')}.` : '') + '\n\nNão dá para desfazer.'
    if (!window.confirm(texto)) return null
    await excluirRegistro('pet', sai.id)
    return 'ok'
  })

  return (
    <div className="flex flex-col gap-2 border-t border-borda pt-3">
      <p className="text-sm text-suave">Sobrou pet repetido depois de juntar? Passe tudo dele para o pet certo e apague (só enquanto durar a Fase de testes).</p>
      {!sai ? (
        <ul className="flex flex-col gap-2">
          {lista.map((p) => (
            <li key={p.id} className="flex items-center justify-between gap-2">
              <span className="font-semibold">{p.nome}</span>
              <Botao variante="secundario" onClick={() => { setEscolhido(p.id); setDestino(null) }}>Apagar pet</Botao>
            </li>
          ))}
        </ul>
      ) : (
        <>
          <p className="font-semibold">Apagar {sai.nome}</p>
          {outros.length > 0 && (
            <ListaBusca rotulo="Passar tudo para" placeholder="Pet que fica" valor={destino} onChange={setDestino}
              opcoes={outros.map((p) => ({ valor: p.id, rotulo: p.nome }))} />
          )}
          <div className="flex flex-wrap gap-2">
            {outros.length > 0 && (
              <Botao disabled={!fica || trabalhando} onClick={passarTudo}>{trabalhando ? 'Aguarde…' : 'Passar tudo e apagar'}</Botao>
            )}
            <Botao variante="secundario" disabled={trabalhando} onClick={soApagar}>Só apagar</Botao>
            <Botao variante="secundario" disabled={trabalhando} onClick={() => setEscolhido(null)}>Voltar</Botao>
          </div>
        </>
      )}
      {erro && <p role="alert" className="text-erro font-semibold">{erro}</p>}
    </div>
  )
}
