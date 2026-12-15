import { useState } from 'react'
import { useCarregar } from './Carregavel'
import ListaBusca from './ListaBusca'
import {
  cadastrarPredio,
  ignorarPredio,
  listarClientesSemCondominio,
  listarCondominios,
  listarPrediosIgnorados,
} from '../dados/clientes'
import { agruparPredios, type GrupoPredio } from '../lib/predios'

async function carregar() {
  const [clientes, ignoradas, condominios] = await Promise.all([
    listarClientesSemCondominio(),
    listarPrediosIgnorados(),
    listarCondominios(),
  ])
  return { grupos: agruparPredios(clientes, ignoradas, condominios), condominios }
}

/**
 * U65 · Aviso de prédio sem condomínio na tela Clientes: 3 ou mais clientes no mesmo endereço sem
 * condomínio. O Carlos escolhe o condomínio (ou digita o nome de um novo) ou toca em "Ignorar".
 */
export default function AvisoPredios({ onMudou }: { onMudou: () => void }) {
  const { dados, recarregar } = useCarregar(carregar)
  const [feito, setFeito] = useState<string | null>(null)
  if (!dados) return null // aviso é extra: sem dados (ou com erro) a tela segue sem ele

  const depois = (msg: string | null) => {
    setFeito(msg)
    recarregar()
    onMudou()
  }

  if (dados.grupos.length === 0) {
    return feito ? <p role="status" className="text-suave">{feito}</p> : null
  }
  return (
    <section aria-label="Prédios sem condomínio" className="flex flex-col gap-3">
      {feito && <p role="status" className="text-suave">{feito}</p>}
      {dados.grupos.map((g) => (
        <CartaoPredio key={g.chaves.join(' ')} grupo={g} condominios={dados.condominios} onFeito={depois} />
      ))}
    </section>
  )
}

function CartaoPredio({ grupo, condominios, onFeito }: {
  grupo: GrupoPredio
  condominios: { id: string; nome: string; bairro: string | null }[]
  onFeito: (msg: string | null) => void
}) {
  const [abrindo, setAbrindo] = useState(false)
  const [condominioId, setCondominioId] = useState<string | null>(grupo.condominioId)
  const [nomeNovo, setNomeNovo] = useState<string | null>(null)
  const [salvando, setSalvando] = useState(false)
  const [erro, setErro] = useState<string | null>(null)

  const endereco = `${grupo.rua}, ${grupo.numero}`
  const opcoes = [
    ...condominios.map((c) => ({ valor: c.id, rotulo: c.nome, detalhe: c.bairro ?? undefined })),
    ...(nomeNovo ? [{ valor: '__novo__', rotulo: nomeNovo, detalhe: 'novo' }] : []),
  ]
  const escolhido = nomeNovo && condominioId === '__novo__' ? nomeNovo : condominios.find((c) => c.id === condominioId)?.nome

  async function executar(acao: () => Promise<string | null>) {
    setSalvando(true)
    setErro(null)
    try {
      onFeito(await acao())
    } catch (e) {
      setErro((e as Error).message)
      setSalvando(false)
    }
  }

  const ids = grupo.clientes.map((c) => c.id)
  const cadastrar = () => executar(async () => {
    if (!condominioId || !escolhido) throw new Error('Escolha o condomínio ou digite o nome de um novo.')
    await cadastrarPredio(ids, condominioId === '__novo__' ? { nome: escolhido } : { condominioId })
    return `Pronto: ${ids.length} clientes ligados ao ${escolhido}. Falta a torre e o apto de cada um na ficha.`
  })
  const ignorar = () => executar(async () => {
    await ignorarPredio(grupo.chaves)
    return null
  })

  return (
    <div className="rounded-2xl border-2 border-amarelo bg-white p-4 flex flex-col gap-3">
      <p>
        <span className="font-semibold">{grupo.clientes.length} clientes na {endereco}</span>
        {grupo.bairro && <span className="text-suave"> · {grupo.bairro}</span>}
        {' '}sem condomínio. {grupo.condominioId ? 'Já existe um condomínio com esse endereço. Ligar a ele?' : 'Cadastrar como condomínio?'}
      </p>
      <p className="text-sm text-suave">{grupo.clientes.map((c) => c.nome).join(', ')}</p>
      {abrindo && (
        <ListaBusca
          rotulo="Condomínio"
          opcoes={opcoes}
          valor={condominioId}
          onChange={setCondominioId}
          onCriar={(nome) => {
            setNomeNovo(nome.trim())
            setCondominioId('__novo__')
          }}
          placeholder="Digite o nome do condomínio"
        />
      )}
      {erro && <p role="alert" className="text-erro">{erro}</p>}
      <div className="flex flex-wrap gap-2">
        {abrindo ? (
          <button type="button" className="botao-principal" disabled={salvando || !escolhido} onClick={cadastrar}>
            {salvando ? 'Salvando…' : 'Ligar os clientes'}
          </button>
        ) : (
          <button type="button" className="botao-principal" onClick={() => setAbrindo(true)}>
            Cadastrar condomínio
          </button>
        )}
        <button type="button" className="botao-secundario" disabled={salvando} onClick={ignorar}>
          Ignorar
        </button>
      </div>
    </div>
  )
}
