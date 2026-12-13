import { useState, type FormEvent } from 'react'
import { apagarPrecoProprio, listarPrecosProprios, listarServicos, mudarPrecoProprioComReajuste, salvarPrecoProprio, type PrecoProprio } from '../dados/precos'
import { listarPets } from '../dados/pets'
import { formatarReais } from '../lib/formatos'
import { formatarData, reajustePorVir, valorProprioNaData } from '../lib/precos'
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
  /** U57: preço com reajuste por vir: pergunta se muda o valor de hoje ou o que vale a partir da data */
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
    if (existente && reajustePorVir(existente, hoje)) return setPergunta(existente)
    try {
      // reajuste já em vigor: o valor de hoje é o novo (o antigo segue para atendimentos antes da data)
      if (existente?.valor_novo_desde) await mudarPrecoProprioComReajuste(existente.id, 'novo', novo.valor)
      else await salvarPrecoProprio(clienteId, pet, novo.servico, novo.valor)
      limpar()
    } catch (x) {
      setErro((x as Error).message)
    }
  }

  async function mudar(qual: 'atual' | 'novo') {
    if (!pergunta || novo.valor == null) return
    try {
      await mudarPrecoProprioComReajuste(pergunta.id, qual, novo.valor)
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
              {reajustePorVir(p, hoje) && (
                <span className="text-sm text-suave"> → {formatarReais(Number(p.valor_novo))} a partir de {formatarData(p.valor_novo_desde!)}</span>
              )}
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
            <p className="font-semibold">
              Este preço já tem reajuste para {formatarReais(Number(pergunta.valor_novo))} a partir de {formatarData(pergunta.valor_novo_desde!)}.
              Qual valor está mudando?
            </p>
            <div className="flex flex-wrap gap-2 justify-end">
              <Botao variante="secundario" onClick={() => setPergunta(null)}>Cancelar</Botao>
              <Botao variante="secundario" onClick={() => mudar('atual')}>O de hoje (antes de {formatarData(pergunta.valor_novo_desde!)})</Botao>
              <Botao onClick={() => mudar('novo')}>O novo (a partir de {formatarData(pergunta.valor_novo_desde!)})</Botao>
            </div>
          </div>
        ) : (
          <Botao type="submit" className="sm:col-span-3 justify-self-end">Gravar preço</Botao>
        )}
      </form>
    </section>
  )
}
