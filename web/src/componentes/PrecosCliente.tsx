import { useState, type FormEvent } from 'react'
import { apagarPrecoProprio, apagarVigenciaProprio, guardarPrecoPet, listarPrecosProprios, listarServicos } from '../dados/precos'
import { dadosReaisDesde } from '../dados/agendaFixa'
import { listarPets } from '../dados/pets'
import { formatarReais } from '../lib/formatos'
import { formatarData, valorProprioNaData, vigenciasFuturas } from '../lib/precos'
import { hojeSP } from '../lib/van'
import Botao from './Botao'
import CampoDinheiro from './CampoDinheiro'
import { useCarregar } from './Carregavel'
import ListaBusca from './ListaBusca'

/**
 * Preços dos pets do cliente (130002, Thábata 16/12): só o que é diferente da tabela P/M/G, sempre de um pet e a
 * partir de um dia. A equipe não vê esta seção.
 */
export default function PrecosCliente({ clienteId }: { clienteId: string }) {
  const precos = useCarregar(() => listarPrecosProprios(clienteId))
  const servicos = useCarregar(listarServicos)
  const pets = useCarregar(() => listarPets(clienteId))
  const hoje = hojeSP()
  // QA 16/12: preço do pet não vale antes do início dos dados reais (01/12/2026)
  const inicio = useCarregar(dadosReaisDesde).dados ?? null
  const [novo, setNovo] = useState<{ pet: string | null; servico: string | null; valor: number | null; desde: string }>({
    pet: null, servico: null, valor: null, desde: hoje,
  })
  const [erro, setErro] = useState<string | null>(null)
  /** preço (ou valor marcado para depois) que espera a confirmação de apagar */
  const [apagando, setApagando] = useState<string | null>(null)
  async function apagar(fazer: () => Promise<unknown>) {
    setErro(null)
    try {
      await fazer()
      setApagando(null)
      precos.recarregar()
    } catch (x) {
      setErro((x as Error).message)
    }
  }
  const confirmar = (rotulo: string, pergunta: string, fazer: () => Promise<unknown>) => (
    <div role="group" aria-label={rotulo} className="rounded-xl bg-aviso p-3 flex flex-wrap items-center gap-2">
      <p className="font-semibold">{pergunta}</p>
      <div className="flex flex-wrap items-center gap-2">
        <Botao variante="voltar" onClick={() => setApagando(null)}>Voltar</Botao>
        <Botao variante="perigo" onClick={() => void apagar(fazer)}>Apagar</Botao>
      </div>
    </div>
  )
  const umPet = pets.dados?.length === 1 ? pets.dados[0].id : null
  const pet = novo.pet ?? umPet

  async function enviar(e: FormEvent) {
    e.preventDefault()
    if (!pet || !novo.servico || novo.valor == null || !novo.desde) return setErro('Escolha o pet, o serviço, o valor e a data.')
    if (inicio && novo.desde < inicio) return setErro(`A data não pode ser antes de ${formatarData(inicio)}, quando começaram os dados do app.`)
    try {
      await guardarPrecoPet(pet, novo.servico, novo.valor, novo.desde)
      setNovo({ pet: null, servico: null, valor: null, desde: hoje })
      setErro(null)
      precos.recarregar()
    } catch (x) {
      setErro((x as Error).message)
    }
  }

  return (
    <section aria-labelledby="titulo-precos" className="bg-white rounded-2xl border border-borda p-4 flex flex-col gap-3">
      <h2 id="titulo-precos" className="sr-only">Preços</h2>
      <p className="text-sm text-suave">
        Só preços diferentes da tabela, por pet. Vale a partir do dia escolhido; finalizados não mudam.
      </p>
      <ul className="divide-y divide-borda">
        {(precos.dados ?? []).map((p) => (
          <li key={p.id} className="py-1 flex flex-col gap-2">
            <div className="min-h-11 flex items-center justify-between gap-2">
            <span>
              {p.pet?.nome ?? 'Pet'} · {p.servico.nome}:{' '}
              {p.desde && p.desde > hoje
                ? <>segue a tabela até {formatarData(p.desde)}, depois <strong>{formatarReais(Number(p.valor))}</strong></>
                : <strong>{formatarReais(valorProprioNaData(p, hoje))}</strong>}
              {p.desde && p.desde <= hoje && <span className="text-sm text-suave"> desde {formatarData(p.desde)}</span>}
              {vigenciasFuturas(p, hoje).map((v) => (
                <span key={v.id} className="text-sm text-suave">
                  {' '}→ {formatarReais(Number(v.valor))} a partir de {formatarData(v.vigencia_inicio)}{' '}
                  <button
                    type="button"
                    className="min-h-11 px-2 underline text-erro"
                    aria-label={`Apagar o valor de ${formatarData(v.vigencia_inicio)}`}
                    onClick={() => setApagando(v.id)}
                  >
                    apagar
                  </button>
                </span>
              ))}
            </span>
            <Botao variante="secundario" className="text-sm" onClick={() => setApagando(p.id)}>
              Voltar para a tabela
            </Botao>
            </div>
            {apagando === p.id && confirmar(`Apagar o preço de ${p.pet?.nome ?? 'Pet'}`,
              `Apagar o preço próprio de ${p.pet?.nome ?? 'Pet'} em ${p.servico.nome}? Volta a valer a tabela.`, () => apagarPrecoProprio(p.id))}
            {vigenciasFuturas(p, hoje).filter((v) => v.id === apagando).map((v) => (
              <div key={v.id}>{confirmar(`Confirmar valor de ${formatarData(v.vigencia_inicio)}`,
                `Apagar o valor de ${formatarReais(Number(v.valor))} marcado para ${formatarData(v.vigencia_inicio)}?`, () => apagarVigenciaProprio(v.id))}</div>
            ))}
          </li>
        ))}
        {precos.dados?.length === 0 && <li className="py-2 text-suave">Segue a tabela.</li>}
      </ul>
      <form noValidate onSubmit={enviar} className="grid sm:grid-cols-4 gap-3 items-end" aria-label="Novo preço do pet">
        <ListaBusca
          rotulo="Pet"
          obrigatorio
          opcoes={(pets.dados ?? []).map((p) => ({ valor: p.id, rotulo: p.nome }))}
          valor={pet}
          onChange={(v) => setNovo({ ...novo, pet: v })}
        />
        <ListaBusca
          rotulo="Serviço"
          opcoes={(servicos.dados ?? []).filter((s) => s.ativo).map((s) => ({ valor: s.id, rotulo: s.nome }))}
          valor={novo.servico}
          onChange={(v) => setNovo({ ...novo, servico: v })}
        />
        <CampoDinheiro rotulo="Valor" valor={novo.valor} onChange={(v) => setNovo({ ...novo, valor: v })} />
        <label className="flex flex-col gap-1 font-semibold">
          A partir de
          <input type="date" className="campo" min={inicio ?? undefined} value={novo.desde} onChange={(e) => setNovo({ ...novo, desde: e.target.value })} />
        </label>
        {erro && <p role="alert" className="sm:col-span-4 text-erro font-semibold">{erro}</p>}
        <Botao type="submit" className="sm:col-span-4 justify-self-end">Gravar preço</Botao>
      </form>
    </section>
  )
}
