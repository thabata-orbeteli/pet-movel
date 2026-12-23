import { useState, type FormEvent } from 'react'
import { criarTipoComissao, mudarTipoComissao, type Servico, type TipoComissao } from '../dados/precos'
import Botao from './Botao'
import CampoDinheiro from './CampoDinheiro'
import ListaBusca from './ListaBusca'

type Props = {
  tipos: TipoComissao[]
  servicos: Servico[]
  onMudou: () => void
}

function LinhaComissao({ tipo, nomeServico, onMudou, onErro }: {
  tipo: TipoComissao
  nomeServico?: string
  onMudou: () => void
  onErro: (m: string | null) => void
}) {
  const [valor, setValor] = useState<number | null>(Number(tipo.valor))
  const [salvando, setSalvando] = useState(false)
  const alterado = valor != null && valor !== Number(tipo.valor)

  async function mudar(campos: Parameters<typeof mudarTipoComissao>[1]) {
    setSalvando(true)
    try {
      await mudarTipoComissao(tipo.id, campos)
      onErro(null)
      onMudou()
    } catch (x) {
      onErro((x as Error).message)
    } finally {
      setSalvando(false)
    }
  }

  return (
    <tr className={`border-t border-borda ${tipo.ativo ? '' : 'opacity-50'}`}>
      <th scope="row" className="py-1.5 pr-2 text-left font-normal">
        <span className="font-semibold">{tipo.nome}</span>
        {!tipo.ativo && <span className="ml-2 rounded-lg bg-aviso px-2 text-sm">inativa</span>}
        <span className="block text-sm text-suave">
          {tipo.servico_id ? `Serviço: ${nomeServico ?? '—'}` : tipo.marcada_pela_equipe ? 'Marcada pela equipe ao finalizar' : 'Sem serviço ligado'}
        </span>
      </th>
      <td className="py-1.5 px-1 w-28 sm:w-36">
        <CampoDinheiro rotulo={`Valor padrão ${tipo.nome}`} semRotulo valor={valor} onChange={setValor} />
      </td>
      <td className="py-1.5 pl-1 w-24 sm:w-52">
        <span className="flex flex-wrap justify-end gap-2">
          <Botao variante="discreto" className="w-24" disabled={!alterado || salvando} onClick={() => valor != null && mudar({ valor })}>
            Salvar
          </Botao>
          <Botao variante="discreto" className="w-24" disabled={salvando} aria-label={`${tipo.ativo ? 'Desativar' : 'Reativar'} ${tipo.nome}`}
            onClick={() => mudar({ ativo: !tipo.ativo })}>
            {tipo.ativo ? 'Desativar' : 'Reativar'}
          </Botao>
        </span>
      </td>
    </tr>
  )
}

/** Tabela editável de tipos de comissão (só o administrador): valor padrão, ativar/desativar e tipo novo. */
export default function TiposComissao({ tipos, servicos, onMudou }: Props) {
  const [erro, setErro] = useState<string | null>(null)
  const [novo, setNovo] = useState<{
    nome: string; valor: number | null; servico: string | null; equipe: boolean
  } | null>(null)

  const nomeServico = (id: string | null) => servicos.find((s) => s.id === id)?.nome

  async function enviar(e: FormEvent) {
    e.preventDefault()
    if (!novo?.nome.trim()) return setErro('Informe o nome da comissão.')
    if (novo.valor == null) return setErro('Informe o valor da comissão.')
    try {
      await criarTipoComissao(novo.nome.trim(), novo.valor, novo.servico, novo.equipe)
      setNovo(null)
      setErro(null)
      onMudou()
    } catch (x) {
      setErro((x as Error).message)
    }
  }

  return (
    <section aria-labelledby="titulo-comissoes" className="bg-white rounded-2xl border border-borda p-4 flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="titulo-comissoes" className="text-xl font-bold">Comissões</h2>
        {!novo && (
          <Botao variante="secundario" onClick={() => setNovo({ nome: '', valor: null, servico: null, equipe: true })}>+ Comissão</Botao>
        )}
      </div>
      <p className="text-sm text-suave">
        Valor novo vale para os próximos atendimentos. Comissão sem serviço (como a G) o banhista marca ao finalizar.
      </p>
      {erro && <p role="alert" className="text-erro font-semibold">{erro}</p>}
      {tipos.length === 0 ? <p className="py-2 text-suave">Nenhuma comissão cadastrada.</p> : (
        <table className="w-full" aria-label="Lista de comissões">
          <thead>
            <tr className="text-left text-sm text-suave">
              <th scope="col" className="py-1 pr-2 font-semibold">Comissão</th>
              <th scope="col" className="py-1 px-1 font-semibold">Valor padrão</th>
              <th scope="col"><span className="sr-only">Ações</span></th>
            </tr>
          </thead>
          <tbody>
            {tipos.map((t) => (
              <LinhaComissao
                key={`${t.id}-${t.valor}`}
                tipo={t}
                nomeServico={nomeServico(t.servico_id)}
                onMudou={onMudou}
                onErro={setErro}
              />
            ))}
          </tbody>
        </table>
      )}
      {novo ? (
        <form onSubmit={enviar} className="rounded-xl border-2 border-amarelo p-3 grid sm:grid-cols-3 gap-3 items-end" aria-label="Nova comissão">
          <label className="flex flex-col gap-1 font-semibold">
            Nome da comissão
            <input className="campo" value={novo.nome} onChange={(e) => setNovo({ ...novo, nome: e.target.value })} />
          </label>
          <CampoDinheiro rotulo="Valor da comissão" valor={novo.valor} onChange={(v) => setNovo({ ...novo, valor: v })} />
          <ListaBusca
            rotulo="Serviço ligado (opcional)"
            opcoes={servicos.filter((s) => s.ativo).map((s) => ({ valor: s.id, rotulo: s.nome }))}
            valor={novo.servico}
            onChange={(v) => setNovo({ ...novo, servico: v })}
          />
          {!novo.servico && (
            <label className="sm:col-span-3 flex items-center gap-2 min-h-11">
              <input type="checkbox" className="size-5" checked={novo.equipe}
                onChange={(e) => setNovo({ ...novo, equipe: e.target.checked })} />
              Marcada pela equipe ao finalizar
            </label>
          )}
          <div className="sm:col-span-3 flex gap-2 justify-end">
            <Botao variante="voltar" onClick={() => { setNovo(null); setErro(null) }}>Cancelar</Botao>
            <Botao type="submit">Salvar</Botao>
          </div>
        </form>
      ) : null}
    </section>
  )
}
