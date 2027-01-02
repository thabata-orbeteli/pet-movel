// Compras de uma fatura do cartão já importada, para corrigir (Tata 31/12): fornecedor, categoria, NF, van ou divisão
// entre vendedores, uma a uma. Mesmo formulário de Despesas › Lançadas; vale com a fatura paga. O total não muda.
import { useState } from 'react'
import Botao from './Botao'
import { useCarregar } from './Carregavel'
import EditarCompraCartao from './EditarCompraCartao'
import { carregarDespesas, type Lancamento } from '../dados/despesas'
import { textoSemNf } from '../lib/contasPagar'
import { formatarReais } from '../lib/formatos'

export default function ComprasFatura({ fatura, mes, aoMudar }: { fatura: string; mes: string; aoMudar: () => void }) {
  const { dados: d, erro, recarregar } = useCarregar(() => carregarDespesas(mes), mes)
  const [editando, setEditando] = useState<string | null>(null)
  if (erro) return <p role="alert" className="text-erro font-semibold">{erro}</p>
  if (!d) return <p className="text-sm text-suave">Carregando as compras…</p>
  const compras = d.lancamentos.filter((l) => l.fatura_cartao_id === fatura)
  const van = (l: Lancamento) => (l.divisao === 'todas' ? 'Todas as vans'
    : l.rateio.map((r) => d.vans.find((v) => v.id === r.van_id)?.nome).filter(Boolean).join(' e '))
  return (
    <ul aria-label="Compras da fatura" className="flex flex-col divide-y divide-borda border-t border-borda">
      {compras.map((l) => {
        const f = d.fornecedores.find((x) => x.id === l.fornecedor_id)
        const categoria = d.categorias.find((c) => c.id === l.categoria_id)?.nome
        const nf = l.nf || textoSemNf(f, categoria)
        const detalhe = [f?.nome ?? 'sem fornecedor', categoria, van(l)].filter(Boolean).join(' · ')
        return (
          <li key={l.id} className="py-2 flex flex-col gap-2">
            <div className="flex items-center gap-3">
              <div className="flex flex-col min-w-0 flex-1">
                <span className="font-semibold break-words">{l.data.slice(8, 10)}/{l.data.slice(5, 7)} · {l.descricao}</span>
                <span className="text-sm text-suave">{detalhe}</span>
                {l.valor > 0 && <span className={`text-sm ${nf ? 'text-suave' : 'text-erro font-semibold'}`}>{l.nf ? `NF ${l.nf}` : nf || 'sem NF'}</span>}
              </div>
              <span className={`font-semibold whitespace-nowrap ${l.valor < 0 ? 'text-verde' : ''}`}>{formatarReais(l.valor)}</span>
              {editando !== l.id && <Botao variante="discreto" aria-label={`Editar ${l.descricao ?? 'compra'}`} onClick={() => setEditando(l.id)}>Editar</Botao>}
            </div>
            {editando === l.id && (
              <EditarCompraCartao l={l} fornecedores={d.fornecedores} categorias={d.categorias} vans={d.vans}
                aoVoltar={() => setEditando(null)} aoSalvar={() => { setEditando(null); recarregar(); aoMudar() }} />
            )}
          </li>
        )
      })}
    </ul>
  )
}
