import { useState } from 'react'
import Botao from './Botao'
import ListaBusca from './ListaBusca'
import { salvarPet, type Especie, type Pet, type PetComComissoes, type TipoComissaoOpcao } from '../dados/pets'
import {
  PORTES, porteAoTrocarRaca, racaAoTrocarEspecie, racasDaEspecie, validarPet,
  type Porte, type RacaOpcao, type Sexo,
} from '../lib/pets'

type Props = {
  clienteId: string
  /** Pet em edição; sem ele, cadastra um novo. */
  pet?: PetComComissoes
  especies: Especie[]
  racas: RacaOpcao[]
  tiposComissao: TipoComissaoOpcao[]
  onSalvo: () => void
  onCancelar: () => void
}

const SEXOS: { valor: Sexo | null; rotulo: string }[] = [
  { valor: null, rotulo: 'Não informado' },
  { valor: 'macho', rotulo: 'Macho' },
  { valor: 'femea', rotulo: 'Fêmea' },
]

export default function PetForm({ clienteId, pet, especies, racas, tiposComissao, onSalvo, onCancelar }: Props) {
  const [nome, setNome] = useState(pet?.nome ?? '')
  const [especieId, setEspecieId] = useState<string | null>(pet?.especie_id ?? null)
  const [racaId, setRacaId] = useState<string | null>(pet?.raca_id ?? null)
  const [porte, setPorte] = useState<Porte | null>(pet?.porte ?? null)
  const [porteDaRaca, setPorteDaRaca] = useState(false)
  const [sexo, setSexo] = useState<Sexo | null>(pet?.sexo ?? null)
  const [pelagem, setPelagem] = useState(pet?.pelagem ?? '')
  const [nascimento, setNascimento] = useState(pet?.nascimento ?? '')
  const [observacoes, setObservacoes] = useState(pet?.observacoes ?? '')
  const [comissoes, setComissoes] = useState<string[]>(pet?.tipos_comissao_ids ?? [])
  const [ativo, setAtivo] = useState(pet?.ativo ?? true)
  const [erros, setErros] = useState<string[]>([])
  const [salvando, setSalvando] = useState(false)

  function trocarEspecie(novaEspecie: string | null) {
    setEspecieId(novaEspecie)
    const racaMantida = racaAoTrocarEspecie(racas, racaId, novaEspecie)
    setRacaId(racaMantida)
    if (racaMantida === null) setPorteDaRaca(false)
  }

  function trocarRaca(nova: string | null) {
    setRacaId(nova)
    const r = porteAoTrocarRaca(racas.find((x) => x.id === nova), porte)
    setPorte(r.porte)
    setPorteDaRaca(r.sugerido)
  }

  async function enviar() {
    const encontrados = validarPet({ nome, especie_id: especieId, porte, nascimento: nascimento || null })
    setErros(encontrados)
    if (encontrados.length || !especieId || !porte) return
    setSalvando(true)
    try {
      const dados: Pet = {
        id: pet?.id, cliente_id: clienteId, nome: nome.trim(), especie_id: especieId, raca_id: racaId, sexo, porte,
        pelagem: pelagem.trim() || null, nascimento: nascimento || null, observacoes: observacoes.trim() || null,
        ativo,
      }
      await salvarPet(dados, comissoes)
      onSalvo()
    } catch (x) {
      setErros([(x as Error).message])
    } finally {
      setSalvando(false)
    }
  }

  function alternarComissao(id: string, marcada: boolean) {
    setComissoes((l) => (marcada ? [...l, id] : l.filter((t) => t !== id)))
  }

  return (
    <div className="rounded-2xl border-2 border-amarelo p-4 flex flex-col gap-3" role="group" aria-label={pet ? `Editar ${pet.nome}` : 'Novo pet'}>
      <h3 className="text-lg font-bold">{pet ? `Editar ${pet.nome}` : 'Novo pet'}</h3>
      <label className="flex flex-col gap-1 font-semibold">
        Nome do pet
        <input className="campo" value={nome} onChange={(e) => setNome(e.target.value)} />
      </label>
      <ListaBusca
        rotulo="Espécie"
        obrigatorio
        opcoes={especies.map((s) => ({ valor: s.id, rotulo: s.nome }))}
        valor={especieId}
        onChange={trocarEspecie}
        placeholder="Cachorro, gato…"
      />
      <ListaBusca
        rotulo="Raça"
        opcoes={racasDaEspecie(racas, especieId).map((r) => ({ valor: r.id, rotulo: r.nome }))}
        valor={racaId}
        onChange={trocarRaca}
        placeholder={especieId ? 'Digite para buscar a raça' : 'Escolha a espécie primeiro'}
      />

      <fieldset className="flex flex-col gap-2">
        <legend className="font-semibold">Porte</legend>
        <div className="flex gap-2">
          {PORTES.map((p) => (
            <label key={p} className={`botao-secundario inline-flex items-center justify-center gap-2 min-w-20 ${porte === p ? 'bg-aviso' : ''}`}>
              <input type="radio" name="porte" className="size-5" checked={porte === p}
                onChange={() => { setPorte(p); setPorteDaRaca(false) }} />
              {p}
            </label>
          ))}
        </div>
        {porteDaRaca && <p className="text-sm text-suave">Sugerido pela raça. Pode mudar se este pet for diferente.</p>}
      </fieldset>

      <fieldset className="flex flex-col gap-2">
        <legend className="font-semibold">Sexo</legend>
        <div className="flex flex-wrap gap-2">
          {SEXOS.map((s) => (
            <label key={s.rotulo} className={`botao-secundario inline-flex items-center gap-2 ${sexo === s.valor ? 'bg-aviso' : ''}`}>
              <input type="radio" name="sexo" className="size-5" checked={sexo === s.valor} onChange={() => setSexo(s.valor)} />
              {s.rotulo}
            </label>
          ))}
        </div>
      </fieldset>

      <div className="grid sm:grid-cols-2 gap-3">
        <label className="flex flex-col gap-1 font-semibold">
          Pelagem
          <input className="campo" value={pelagem} onChange={(e) => setPelagem(e.target.value)} placeholder="curta, longa, dupla…" />
        </label>
        <label className="flex flex-col gap-1 font-semibold">
          Nascimento
          <input className="campo" type="date" value={nascimento} onChange={(e) => setNascimento(e.target.value)} />
        </label>
      </div>
      <label className="flex flex-col gap-1 font-semibold">
        Observações para a equipe
        <textarea className="campo py-2" rows={3} value={observacoes} onChange={(e) => setObservacoes(e.target.value)}
          placeholder="tem medo de secador, não gosta de patas…" />
      </label>

      {tiposComissao.length > 0 && (
        <fieldset className="flex flex-col">
          <legend className="font-semibold">Comissões marcadas por padrão</legend>
          <p className="text-sm text-suave mb-1">Já vem marcada ao finalizar o atendimento deste pet (ex.: G).</p>
          {tiposComissao.map((t) => (
            <label key={t.id} className="flex items-center gap-2 min-h-11">
              <input type="checkbox" className="size-5" checked={comissoes.includes(t.id)}
                onChange={(e) => alternarComissao(t.id, e.target.checked)} />
              {t.nome}
            </label>
          ))}
        </fieldset>
      )}

      {pet && (
        <label className="flex items-center gap-2 min-h-11">
          <input type="checkbox" className="size-5" checked={ativo} onChange={(e) => setAtivo(e.target.checked)} />
          Pet ativo
        </label>
      )}

      {erros.length > 0 && (
        <div role="alert" className="rounded-xl bg-aviso p-3">
          <p className="font-semibold">Falta acertar:</p>
          <ul className="list-disc pl-5">{erros.map((e) => <li key={e}>{e}</li>)}</ul>
        </div>
      )}
      <div className="flex justify-end gap-2">
        <Botao variante="secundario" onClick={onCancelar}>Cancelar</Botao>
        <Botao disabled={salvando} onClick={enviar}>{salvando ? 'Salvando…' : 'Salvar pet'}</Botao>
      </div>
    </div>
  )
}
