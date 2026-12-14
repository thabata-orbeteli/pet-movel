import { useState, type FormEvent } from 'react'
import { apagarPrecoProprio, apagarVigenciaProprio, listarPrecosProprios, listarServicos, mudarValorProprio, salvarPrecoProprio, type PrecoProprio } from '../dados/precos'
import { listarPets } from '../dados/pets'
import { formatarReais } from '../lib/formatos'
import { formatarData, valorProprioNaData, vigenciaNaData, vigenciasFuturas } from '../lib/precos'
import { hojeSP } from '../lib/van'
import Botao from './Botao'
import CampoDinheiro from './CampoDinheiro'
import { useCarregar } from './Carregavel'
import ListaBusca from './ListaBusca'

const TODOS = 'todos'

/** Preços próprios do cliente (todos os pets) ou de um pet. A equipe não vê esta seção. */
export default function PrecosCliente({ clienteId }: { clienteId: string }) {
  const precos = useCarregar(() => listarPrecosProprios(clienteId))
  const servicos = useCarregar(listarServicos)
  const pets = useCarregar(() => listarPets(clienteId))
  const [novo, setNovo] = useState<{ pet: string | null; servico: string | null; valor: number | null }>({
    pet: TODOS, servico: null, valor: null,
  })
  const [erro, setErro] = useState<string | null>(null)
  /** U59: preço com valores marcados para datas futuras: pergunta se muda o valor de hoje ou o de uma data */
  const [pergunta, setPergunta] = useState<PrecoProprio | null>(null)
  const hoje = hojeSP()

  function limpar() {
    setNovo({ pet: TODOS, servico: null, valor: null })
    setPergunta(null)
    setErro(null)
    precos.recarregar()
  }

  async function enviar(e: FormEvent) {
    e.preventDefault()
    if (!novo.servico || novo.valor == null) return setErro('Escolha o serviço e o valor.')
    const pet = novo.pet === TODOS ? null : novo.pet
    const existente = (precos.dados ?? []).find((p) => p.servico_id === novo.servico && p.pet_id === pet)
    if (existente && vigenciasFuturas(existente, hoje).length > 0) return setPergunta(existente)
    try {
      // preço que já existe: muda o valor de hoje (a vigência em vigor ou, sem ela, o valor inicial)
      if (existente) await mudarValorProprio(existente.id, vigenciaNaData(existente, hoje)?.id ?? null, novo.valor)
      else await salvarPrecoProprio(clienteId, pet, novo.servico, novo.valor)
      limpar()
    } catch (x) {
      setErro((x as Error).message)
    }
  }

  /** vigenciaId null = o valor de hoje */
  async function mudar(vigenciaId: string | null) {
    if (!pergunta || novo.valor == null) return
    try {
      await mudarValorProprio(pergunta.id, vigenciaId ?? vigenciaNaData(pergunta, hoje)?.id ?? null, novo.valor)
      limpar()
    } catch (x) {
      setErro((x as Error).message)
    }
  }

  return (
    <section aria-labelledby="titulo-precos" className="bg-white rounded-2xl border border-borda p-4 flex flex-col gap-3">
      <h2 id="titulo-precos" className="text-xl font-bold">Preços deste cliente</h2>
      <p className="text-sm text-suave">
        Só o que é diferente da tabela. Preço do pet vale antes do preço do cliente. Mudar vale para o que ainda não foi
        finalizado; não muda no reajuste da tabela (só em Preços › Reajuste › Reajustar preços próprios). A equipe não vê
        esta seção.
      </p>
      <ul className="divide-y divide-borda">
        {(precos.dados ?? []).map((p) => (
          <li key={p.id} className="min-h-11 flex items-center justify-between gap-2">
            <span>
              {p.servico.nome} · {p.pet ? p.pet.nome : 'todos os pets'}: <strong>{formatarReais(valorProprioNaData(p, hoje))}</strong>
              {vigenciasFuturas(p, hoje).map((v) => (
                <span key={v.id} className="text-sm text-suave">
                  {' '}→ {formatarReais(Number(v.valor))} a partir de {formatarData(v.vigencia_inicio)}{' '}
                  <button
                    type="button"
                    className="min-h-11 px-2 underline text-erro"
                    aria-label={`Apagar o valor de ${formatarData(v.vigencia_inicio)}`}
                    onClick={() => apagarVigenciaProprio(v.id).then(precos.recarregar, (x: Error) => setErro(x.message))}
                  >
                    apagar
                  </button>
                </span>
              ))}
            </span>
            <Botao variante="secundario" className="text-sm" onClick={() => apagarPrecoProprio(p.id).then(precos.recarregar, (x: Error) => setErro(x.message))}>
              Remover
            </Botao>
          </li>
        ))}
        {precos.dados?.length === 0 && <li className="py-2 text-suave">Segue a tabela.</li>}
      </ul>
      <form onSubmit={enviar} className="grid sm:grid-cols-3 gap-3 items-end" aria-label="Novo preço próprio">
        <ListaBusca
          rotulo="Serviço"
          opcoes={(servicos.dados ?? []).filter((s) => s.ativo).map((s) => ({ valor: s.id, rotulo: s.nome }))}
          valor={novo.servico}
          onChange={(v) => setNovo({ ...novo, servico: v })}
        />
        <ListaBusca
          rotulo="Para"
          obrigatorio
          opcoes={[{ valor: TODOS, rotulo: 'Todos os pets' }, ...(pets.dados ?? []).map((p) => ({ valor: p.id, rotulo: p.nome }))]}
          valor={novo.pet}
          onChange={(v) => setNovo({ ...novo, pet: v ?? TODOS })}
        />
        <CampoDinheiro rotulo="Valor" valor={novo.valor} onChange={(v) => setNovo({ ...novo, valor: v })} />
        {erro && <p role="alert" className="sm:col-span-3 text-erro font-semibold">{erro}</p>}
        {pergunta ? (
          <div role="group" aria-label="Qual valor muda" className="sm:col-span-3 rounded-xl bg-aviso border border-amarelo p-3 flex flex-col gap-2">
            <p className="font-semibold">Este preço já tem valor marcado para outra data. Qual valor está mudando?</p>
            <div className="flex flex-wrap gap-2 justify-end">
              <Botao variante="secundario" onClick={() => setPergunta(null)}>Cancelar</Botao>
              <Botao variante="secundario" onClick={() => mudar(null)}>O de hoje</Botao>
              {vigenciasFuturas(pergunta, hoje).map((v) => (
                <Botao key={v.id} onClick={() => mudar(v.id)}>O de {formatarData(v.vigencia_inicio)} em diante</Botao>
              ))}
            </div>
          </div>
        ) : (
          <Botao type="submit" className="sm:col-span-3 justify-self-end">Gravar preço</Botao>
        )}
      </form>
    </section>
  )
}
