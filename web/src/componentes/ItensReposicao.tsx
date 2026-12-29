import { useState, type FormEvent } from 'react'
import Botao from './Botao'
import { useCarregar } from './Carregavel'
import { criarItemReposicao, listarItensReposicao, mudarItemReposicao } from '../dados/itensReposicao'

/** U111 (Thábata 22/12): lista "Pedidos de reposição"; cada item ativo vira um botão na aba Pedidos › Reposição da van. */
export default function ItensReposicao({ className = '' }: { className?: string }) {
  const { dados: itens, erro: erroCarga, recarregar } = useCarregar(listarItensReposicao)
  // ordem alfabética (Tata 29/12), com os desativados no fim
  const emOrdem = [...(itens ?? [])].sort((a, b) =>
    Number(b.ativo) - Number(a.ativo) || a.nome.localeCompare(b.nome, 'pt-BR', { sensitivity: 'base' }))
  const [erro, setErro] = useState<string | null>(null)
  const [novo, setNovo] = useState<string | null>(null)
  const [editando, setEditando] = useState<{ id: string; nome: string } | null>(null)

  async function rodar(fn: () => Promise<unknown>) {
    setErro(null)
    try {
      await fn()
      recarregar()
      return true
    } catch (e) {
      setErro((e as Error).message)
      return false
    }
  }
  async function criar(e: FormEvent) {
    e.preventDefault()
    if (await rodar(() => criarItemReposicao(novo ?? ''))) setNovo(null)
  }
  async function salvar(e: FormEvent) {
    e.preventDefault()
    if (editando && await rodar(() => mudarItemReposicao(editando.id, { nome: editando.nome }))) setEditando(null)
  }

  return (
    <section aria-labelledby="sec-reposicao" className={className}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="sec-reposicao" className="text-2xl font-bold">Pedidos de reposição</h2>
        {novo == null && <Botao variante="secundario" onClick={() => setNovo('')}>+ Item</Botao>}
      </div>
      <p className="text-suave">O que estiver aqui aparece como botão na aba Pedidos › Reposição da van (um toque pede). Desativar tira da van sem apagar os pedidos antigos.</p>
      {novo != null && (
        <form onSubmit={criar} aria-label="Novo item de reposição" className="flex flex-wrap items-end gap-2">
          <input className="campo flex-1" value={novo} maxLength={80} onChange={(e) => setNovo(e.target.value)}
            placeholder="Ex.: Repor perfume" aria-label="Nome do novo item" />
          <Botao variante="voltar" onClick={() => setNovo(null)}>Cancelar</Botao>
          <Botao type="submit">Salvar</Botao>
        </form>
      )}
      {(erro || erroCarga) && <p role="alert" className="text-erro">{erro ?? erroCarga}</p>}
      <ul className="divide-y divide-borda">
        {emOrdem.map((i) => (
          <li key={i.id} className="py-1.5">
            {editando?.id === i.id ? (
              <form onSubmit={salvar} aria-label="Renomear item" className="flex flex-wrap items-end gap-2">
                <input className="campo flex-1" value={editando.nome} maxLength={80} aria-label="Novo nome"
                  onChange={(e) => setEditando({ ...editando, nome: e.target.value })} />
                <Botao variante="voltar" onClick={() => setEditando(null)}>Cancelar</Botao>
                <Botao type="submit">Salvar</Botao>
              </form>
            ) : (
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className={i.ativo ? 'font-semibold' : 'text-suave'}>{i.nome}{!i.ativo && ' · desativado'}</span>
                <span className="flex gap-2">
                  <Botao variante="discreto" aria-label={`Editar ${i.nome}`} onClick={() => setEditando({ id: i.id, nome: i.nome })}>Editar</Botao>
                  <Botao variante="discreto" aria-label={`${i.ativo ? 'Desativar' : 'Ativar'} ${i.nome}`}
                    onClick={() => void rodar(() => mudarItemReposicao(i.id, { ativo: !i.ativo }))}>
                    {i.ativo ? 'Desativar' : 'Ativar'}
                  </Botao>
                </span>
              </div>
            )}
          </li>
        ))}
        {itens && itens.length === 0 && <li className="py-1.5 text-suave">Nenhum item. A van só escreve o pedido.</li>}
      </ul>
    </section>
  )
}
