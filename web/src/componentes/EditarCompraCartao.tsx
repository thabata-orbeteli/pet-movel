// Editar compra do cartão já salva (Thábata 20/12): trocar fornecedor, categoria, NF e van, ou dividir entre vendedores
// (Mercado Livre). As partes somam o valor da compra, então o total da fatura não muda.
import { useState } from 'react'
import Botao from './Botao'
import CampoDinheiro from './CampoDinheiro'
import ListaBusca from './ListaBusca'
import type { CategoriaDespesa, Lancamento, VanDespesa } from '../dados/despesas'
import type { Fornecedor } from '../dados/contasPagar'
import { editarCompraCartao, type ParteCompra } from '../dados/faturaCartao'
import { formatarReais } from '../lib/formatos'

const MANTER = 'manter'
const centavos = (v: number) => Math.round(v * 100)

export default function EditarCompraCartao({ l, fornecedores, categorias, vans, aoSalvar, aoVoltar }: {
  l: Lancamento; fornecedores: Fornecedor[]; categorias: CategoriaDespesa[]; vans: VanDespesa[]
  aoSalvar: () => void; aoVoltar: () => void
}) {
  const [partes, setPartes] = useState<ParteCompra[]>([
    { fornecedor_id: l.fornecedor_id ?? null, categoria_id: l.categoria_id, nf: l.nf ?? '', valor: l.valor },
  ])
  const [van, setVan] = useState<string>(MANTER)
  const [erro, setErro] = useState<string | null>(null)
  const [salvando, setSalvando] = useState(false)
  const dividida = partes.length > 1
  const soma = partes.reduce((t, p) => t + centavos(p.valor ?? 0), 0) / 100
  const falta = Math.round((l.valor - soma) * 100) / 100

  const opcoesForn = fornecedores.filter((f) => f.ativo || f.id === l.fornecedor_id).map((f) => ({ valor: f.id, rotulo: f.nome }))
  const opcoesCat = categorias.filter((c) => (c.ativa || c.id === l.categoria_id) && c.uso !== 'van' && c.codigo !== 'das')
    .map((c) => ({ valor: c.id, rotulo: c.nome }))
  const opcoesVan = [
    { valor: MANTER, rotulo: 'Manter como está' },
    { valor: 'todas', rotulo: 'Todas as vans' },
    ...vans.filter((v) => v.ativa).map((v) => ({ valor: v.id, rotulo: v.nome })),
  ]

  function mudar(i: number, p: Partial<ParteCompra>) {
    setPartes((ps) => ps.map((x, k) => (k === i ? { ...x, ...p } : x)))
  }
  function dividir() {
    // a primeira fica com o valor todo; a nova começa vazia para digitar
    setPartes((ps) => [...ps, { fornecedor_id: null, categoria_id: ps[0].categoria_id, nf: '', valor: null }])
  }
  async function salvar() {
    if (partes.some((p) => !p.categoria_id)) { setErro('Escolha a categoria'); return }
    if (dividida && partes.some((p) => !p.fornecedor_id)) { setErro('Escolha o fornecedor de cada parte'); return }
    if (dividida && partes.some((p) => !p.valor || p.valor <= 0)) { setErro('Diga o valor de cada parte'); return }
    if (dividida && falta !== 0) { setErro(`As partes precisam somar ${formatarReais(l.valor)} (${falta > 0 ? 'faltam' : 'passou'} ${formatarReais(Math.abs(falta))})`); return }
    setErro(null)
    setSalvando(true)
    try {
      await editarCompraCartao(l.id, partes.map((p) => ({ ...p, nf: p.nf.trim(), valor: dividida ? p.valor : undefined })),
        van === MANTER ? null : van)
      aoSalvar()
    } catch (e) {
      setErro((e as Error).message)
    } finally {
      setSalvando(false)
    }
  }

  return (
    <div className="flex flex-col gap-3 p-3 bg-gray-50 rounded" role="group" aria-label={`Editar compra ${l.descricao ?? ''}`}>
      <p className="font-semibold">{l.descricao} · {formatarReais(l.valor)}</p>
      {partes.map((p, i) => (
        <fieldset key={i} className="flex flex-wrap items-end gap-3 border-t pt-2" aria-label={dividida ? `Parte ${i + 1}` : 'Compra'}>
          {dividida && <legend className="text-sm font-semibold">Parte {i + 1}</legend>}
          <div className="min-w-56 flex-1">
            <ListaBusca rotulo={dividida ? 'Fornecedor' : 'Fornecedor (opcional)'} valor={p.fornecedor_id} opcoes={opcoesForn}
              onChange={(v) => {
                // fornecedor com categoria cadastrada: sugere a categoria dele
                const f = fornecedores.find((x) => x.id === v)
                mudar(i, { fornecedor_id: v, ...(f?.categoria_id ? { categoria_id: f.categoria_id } : {}) })
              }} />
          </div>
          <div className="min-w-56 flex-1">
            <ListaBusca rotulo="Categoria" obrigatorio valor={p.categoria_id} opcoes={opcoesCat} onChange={(v) => mudar(i, { categoria_id: v })} />
          </div>
          <label className="flex flex-col gap-1 w-44">
            <span className="font-semibold">Número da NF</span>
            <input className="campo" value={p.nf} maxLength={200} title="Mais de uma NF: separe por vírgula"
              onChange={(e) => mudar(i, { nf: e.target.value })} />
          </label>
          {dividida && (
            <div className="w-40"><CampoDinheiro rotulo="Valor" valor={p.valor ?? null} onChange={(v) => mudar(i, { valor: v })} /></div>
          )}
          {dividida && (
            <Botao variante="discreto" aria-label={`Tirar a parte ${i + 1}`}
              onClick={() => setPartes((ps) => ps.length === 2 ? [{ ...ps[1 - i], valor: l.valor }] : ps.filter((_, k) => k !== i))}>Tirar</Botao>
          )}
        </fieldset>
      ))}
      {l.valor > 0 && <Botao variante="secundario" className="self-start" onClick={dividir}>
        {dividida ? '+ Outro fornecedor' : 'Dividir entre fornecedores'}</Botao>}
      {dividida && (
        <p className={`text-sm ${falta === 0 ? 'text-suave' : 'font-semibold text-red-700'}`}>
          Soma das partes: {formatarReais(soma)}{falta !== 0 && ` (${falta > 0 ? 'faltam' : 'passou'} ${formatarReais(Math.abs(falta))})`}
        </p>
      )}
      <div className="max-w-xs">
        <ListaBusca rotulo="Van" obrigatorio valor={van} opcoes={opcoesVan} onChange={(v) => setVan(v ?? MANTER)} />
      </div>
      <p className="text-sm text-suave">
        O total da fatura não muda. Dividida, cada parte vira uma linha, e a próxima parcela já vem dividida do mesmo jeito.
        Com o mês fechado, só a NF muda.
      </p>
      {erro && <p role="alert" className="text-red-700 font-semibold">{erro}</p>}
      <div className="flex gap-2">
        <Botao onClick={() => void salvar()} disabled={salvando}>Salvar</Botao>
        <Botao variante="secundario" onClick={aoVoltar}>Voltar</Botao>
      </div>
    </div>
  )
}
