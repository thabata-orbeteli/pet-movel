import { useState, type FormEvent } from 'react'
import { apagarPrecoProprio, listarPrecosProprios, listarServicos, salvarPrecoProprio } from '../dados/precos'
import { listarPets } from '../dados/pets'
import { formatarReais } from '../lib/formatos'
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

  async function enviar(e: FormEvent) {
    e.preventDefault()
    if (!novo.servico || novo.valor == null) return setErro('Escolha o serviço e o valor.')
    try {
      await salvarPrecoProprio(clienteId, novo.pet === TODOS ? null : novo.pet, novo.servico, novo.valor)
      setNovo({ pet: TODOS, servico: null, valor: null })
      setErro(null)
      precos.recarregar()
    } catch (x) {
      setErro((x as Error).message)
    }
  }

  return (
    <section aria-labelledby="titulo-precos" className="bg-white rounded-2xl border border-borda p-4 flex flex-col gap-3">
      <h2 id="titulo-precos" className="text-xl font-bold">Preços deste cliente</h2>
      <p className="text-sm text-suave">
        Só o que é diferente da tabela. Preço do pet vale antes do preço do cliente. Mudar vale para o que ainda não foi
        finalizado; não muda no reajuste. A equipe não vê esta seção.
      </p>
      <ul className="divide-y divide-borda">
        {(precos.dados ?? []).map((p) => (
          <li key={p.id} className="min-h-11 flex items-center justify-between gap-2">
            <span>
              {p.servico.nome} · {p.pet ? p.pet.nome : 'todos os pets'}: <strong>{formatarReais(Number(p.valor))}</strong>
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
        <Botao type="submit" className="sm:col-span-3 justify-self-end">Gravar preço</Botao>
      </form>
    </section>
  )
}
