import { useEffect, useState } from 'react'
import Botao from './Botao'
import ListaBusca from './ListaBusca'
import { inativarPet, salvarPet, type Especie, type Pet, type PetCadastrado } from '../dados/pets'
import {
  IDADE_IDOSO, MOTIVOS_INATIVO, PORTES, idadeEmAnos, motivoParaGravar, nomeAoTrocarRaca, type MotivoInativo, porteAoTrocarRaca, opcoesPelagem, racaAoTrocarEspecie, racasDaEspecie, validarPet,
  type Porte, type RacaOpcao, type Sexo,
} from '../lib/pets'

type Props = {
  clienteId: string
  /** Pet em edição; sem ele, cadastra um novo. */
  pet?: PetCadastrado
  especies: Especie[]
  racas: RacaOpcao[]
  onSalvo: () => void
  onCancelar: () => void
}

const SEXOS: { valor: Sexo; rotulo: string }[] = [
  { valor: 'macho', rotulo: 'Macho' },
  { valor: 'femea', rotulo: 'Fêmea' },
]

export default function PetForm({ clienteId, pet, especies, racas, onSalvo, onCancelar }: Props) {
  const [nome, setNome] = useState(pet?.nome ?? '')
  const [especieId, setEspecieId] = useState<string | null>(pet?.especie_id ?? null)
  const [racaId, setRacaId] = useState<string | null>(pet?.raca_id ?? null)
  const [porte, setPorte] = useState<Porte | null>(pet?.porte ?? null)
  const [porteDaRaca, setPorteDaRaca] = useState(false)
  const [sexo, setSexo] = useState<Sexo | null>(pet?.sexo ?? null)
  const [pelagem, setPelagem] = useState<string | null>(pet?.pelagem ?? null)
  const [nascimento, setNascimento] = useState(pet?.nascimento ?? '')
  const [idoso, setIdoso] = useState(pet?.idoso ?? false)
  const [observacoes, setObservacoes] = useState(pet?.observacoes ?? '')
  const [notaEquipe, setNotaEquipe] = useState(pet?.nota_equipe ?? '')
  const [ativo, setAtivo] = useState(pet?.ativo ?? true)
  // U98: ao desmarcar "Pet ativo" de um pet ativo, pede o motivo e mostra de quantos agendamentos ele sai
  const inativando = !!pet?.id && pet.ativo && !ativo
  const [motivo, setMotivo] = useState<MotivoInativo | null>(null)
  const [detalhe, setDetalhe] = useState('')
  const [previa, setPrevia] = useState<{ agendamentos: number; cancelados: number; agenda_fixa: number } | null>(null)
  useEffect(() => {
    if (!inativando || !pet?.id) { setPrevia(null); return }
    let vivo = true
    inativarPet(pet.id, null, false).then((r) => { if (vivo) setPrevia(r) }, () => { if (vivo) setPrevia(null) })
    return () => { vivo = false }
  }, [inativando, pet?.id])
  const [erros, setErros] = useState<string[]>([])
  const [salvando, setSalvando] = useState(false)

  const idadeNasc = idadeEmAnos(nascimento || null) ?? -1

  function trocarEspecie(novaEspecie: string | null) {
    setEspecieId(novaEspecie)
    const racaMantida = racaAoTrocarEspecie(racas, racaId, novaEspecie)
    setRacaId(racaMantida)
    if (racaMantida === null) setPorteDaRaca(false)
  }

  function trocarRaca(nova: string | null) {
    setRacaId(nova)
    const raca = racas.find((x) => x.id === nova)
    const r = porteAoTrocarRaca(raca, porte)
    setPorte(r.porte)
    setPorteDaRaca(r.sugerido)
    if (raca?.pelagem_padrao) setPelagem(raca.pelagem_padrao) // U91: vem da raça e pode ser trocada
    setNome((n) => nomeAoTrocarRaca(n, raca, racas)) // U94: nome vazio/genérico vira o nome da raça (nome de verdade fica)
  }

  async function enviar() {
    const encontrados = validarPet({ nome, especie_id: especieId, porte, nascimento: nascimento || null })
    if (inativando && !motivo) encontrados.push('Escolha o motivo de inativar o pet.')
    setErros(encontrados)
    if (encontrados.length || !especieId || !porte) return
    setSalvando(true)
    try {
      const dados: Pet = {
        id: pet?.id, cliente_id: clienteId, nome: nome.trim(), especie_id: especieId, raca_id: racaId, sexo, porte,
        pelagem, nascimento: nascimento || null, idoso, observacoes: observacoes.trim() || null,
        ...(pet ? { nota_equipe: notaEquipe.trim() || null } : {}),
        ativo: inativando ? true : ativo, // U98: inativar vai pela inativarPet, que também limpa a agenda
      }
      await salvarPet(dados)
      if (inativando && pet?.id && motivo) await inativarPet(pet.id, motivoParaGravar(motivo, detalhe), true)
      onSalvo()
    } catch (x) {
      setErros([(x as Error).message])
    } finally {
      setSalvando(false)
    }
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

      <div className="flex flex-col gap-1">
        <ListaBusca
          rotulo="Porte"
          opcoes={PORTES.map((p) => ({ valor: p, rotulo: p }))}
          valor={porte}
          onChange={(v) => { setPorte(v as Porte | null); setPorteDaRaca(false) }}
          placeholder="P, M ou G"
          obrigatorio
        />
        {porteDaRaca && <p className="text-sm text-suave">Sugerido pela raça. Pode mudar se este pet for diferente.</p>}
      </div>

      <ListaBusca
        rotulo="Sexo"
        opcoes={SEXOS.map((s) => ({ valor: s.valor, rotulo: s.rotulo }))}
        valor={sexo}
        onChange={(v) => setSexo(v as Sexo | null)}
        placeholder="Não informado"
      />

      <div className="grid sm:grid-cols-2 gap-3">
        <ListaBusca rotulo="Pelagem" opcoes={opcoesPelagem(pelagem)} valor={pelagem} onChange={setPelagem} placeholder="Não informada" />
        <label className="flex flex-col gap-1 font-semibold">
          Nascimento
          <input className="campo" type="date" value={nascimento} onChange={(e) => setNascimento(e.target.value)} />
        </label>
      </div>
      {/* U66: idoso sem burocracia: marca à mão ou o app calcula pela data de nascimento, se tiver */}
      <div className="flex flex-col gap-1">
        <label className="flex items-center gap-2 min-h-11 font-semibold">
          <input type="checkbox" className="size-5" checked={idoso || idadeNasc >= IDADE_IDOSO}
            disabled={idadeNasc >= IDADE_IDOSO} onChange={(e) => setIdoso(e.target.checked)} />
          Pet idoso
        </label>
        <p className="text-sm text-suave">
          {idadeNasc >= IDADE_IDOSO
            ? `Idoso pela data de nascimento (${idadeNasc} anos).`
            : `Com a data de nascimento, vira Idoso sozinho aos ${IDADE_IDOSO} anos. Só sabe o ano? Use 1º de janeiro.`}
        </p>
      </div>
      <label className="flex flex-col gap-1 font-semibold">
        Observações para a equipe
        <textarea className="campo py-2" rows={3} value={observacoes} onChange={(e) => setObservacoes(e.target.value)}
          placeholder="tem medo de secador, não gosta de patas…" />
      </label>
      {/* U49: anotação da equipe (a van grava; o Carlos edita, apaga ou copia para as observações) */}
      {pet?.nota_equipe && (
        <div className="flex flex-col gap-1">
          <label className="flex flex-col gap-1 font-semibold">
            Anotação da equipe
            <textarea className="campo py-2" rows={2} maxLength={500} value={notaEquipe} onChange={(e) => setNotaEquipe(e.target.value)} />
          </label>
          <div className="flex gap-2">
            <Botao variante="secundario" disabled={!notaEquipe.trim()}
              onClick={() => { setObservacoes((o) => [o.trim(), notaEquipe.trim()].filter(Boolean).join('\n')); setNotaEquipe('') }}>
              Copiar para as observações
            </Botao>
            <Botao variante="secundario" disabled={!notaEquipe} onClick={() => setNotaEquipe('')}>Apagar anotação</Botao>
          </div>
          <p className="text-sm text-suave">Apagar ou copiar vale ao salvar o pet.</p>
        </div>
      )}


      {pet && (
        <label className="flex items-center gap-2 min-h-11">
          <input type="checkbox" className="size-5" checked={ativo} onChange={(e) => setAtivo(e.target.checked)} />
          Pet ativo
        </label>
      )}
      {inativando && (
        <div className="rounded-xl border-2 border-amarelo p-3 flex flex-col gap-2">
          <span className="w-full sm:w-72">
            <ListaBusca rotulo="Motivo" obrigatorio opcoes={MOTIVOS_INATIVO.map((m) => ({ valor: m, rotulo: m }))}
              valor={motivo} onChange={(v) => setMotivo(v as MotivoInativo | null)} />
          </span>
          {motivo === 'Outro' && (
            <label className="flex flex-col gap-1 font-semibold">
              Qual? (opcional)
              <input className="campo" maxLength={120} value={detalhe} onChange={(e) => setDetalhe(e.target.value)} />
            </label>
          )}
          {previa && (previa.agendamentos > 0 || previa.agenda_fixa > 0) && (
            <p className="text-sm">
              O pet sai de {[
                previa.agendamentos > 0 && `${previa.agendamentos} ${previa.agendamentos === 1 ? 'agendamento' : 'agendamentos'}${previa.cancelados > 0 ? ` (${previa.cancelados} ${previa.cancelados === 1 ? 'fica sem pet e é cancelado' : 'ficam sem pet e são cancelados'})` : ''}`,
                previa.agenda_fixa > 0 && `${previa.agenda_fixa} ${previa.agenda_fixa === 1 ? 'posição' : 'posições'} da agenda fixa`,
              ].filter(Boolean).join(' e de ')}.
            </p>
          )}
          <p className="text-sm text-suave">O histórico e as faturas passadas não mudam. A data de hoje fica gravada.</p>
        </div>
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
