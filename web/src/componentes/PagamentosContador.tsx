import { Fragment, useState } from 'react'
import { notaGastoCaixa } from '../dados/caixa'
import { definirNfDespesa } from '../dados/contasPagar'
import type { LinhaPagamento, PagamentosContador as Dados } from '../dados/relatorios'
import { formatarReais } from '../lib/formatos'
import { dataBr, formatarCnpj, rotuloForma } from '../lib/relatorios'
import { Filtros } from './Abas'
import Botao from './Botao'
import Secao from './SecaoRelatorio'

// Thábata 20/12: os pagamentos que podem ter NF ganham "Incluir NF"/"Editar NF" (vale em todo lugar: grava na própria
// despesa, compra do cartão ou gasto do caixa). Fornecedor que não emite NF não ganha o botão nem o destaque.
const CUPOM = 'Cupom (foto)'
const podeNf = (l: LinhaPagamento) => !!l.id && ['despesa', 'cartao', 'caixa'].includes(l.origem) && !l.fornecedor_sem_nf
const temNf = (l: LinhaPagamento) => !!l.nf && l.nf !== CUPOM

function NotaPagamento({ l, aoSalvar, aoVoltar }: { l: LinhaPagamento; aoSalvar: () => void; aoVoltar: () => void }) {
  const [nf, setNf] = useState(temNf(l) ? l.nf ?? '' : '')
  const [erro, setErro] = useState<string | null>(null)
  const [salvando, setSalvando] = useState(false)
  async function salvar() {
    if (!l.id) return
    setSalvando(true)
    try {
      if (l.origem === 'caixa') await notaGastoCaixa(l.id, nf.trim())
      else await definirNfDespesa(l.id, nf.trim())
      aoSalvar()
    } catch (e) {
      setErro((e as Error).message)
    } finally {
      setSalvando(false)
    }
  }
  return (
    <div className="flex flex-col gap-2 p-2 bg-neutro-fundo" role="group" aria-label={`NF de ${l.descricao ?? 'pagamento'}`}>
      <label className="flex flex-col gap-1 max-w-md">
        <span className="text-sm font-semibold">Número da NF</span>
        <input className="campo" value={nf} maxLength={200} title="Mais de uma NF: separe por vírgula" onChange={(e) => setNf(e.target.value)} />
      </label>
      <p className="text-sm text-suave">Vale em todo lugar (Despesas, Contas a pagar, planilha do contador). Vazio tira a NF.</p>
      {erro && <p role="alert" className="text-erro font-semibold">{erro}</p>}
      <div className="flex gap-2">
        <Botao onClick={() => void salvar()} disabled={salvando}>Salvar NF</Botao>
        <Botao variante="voltar" onClick={aoVoltar}>Voltar</Botao>
      </div>
    </div>
  )
}

/** Pagamentos do mês, um por linha, com "Incluir NF" (U28). Saiu de Relatórios (U86): fica só em Para o contador, abrindo nos que faltam (Tata 31/12). */
export default function PagamentosContador({ p, recarregar }: { p: Dados; recarregar: () => void }) {
  const [notaDe, setNotaDe] = useState<string | null>(null)
  const semNf = p.linhas.filter((l) => l.sem_nf).length
  const [ver, setVer] = useState<'sem' | 'todos'>(semNf > 0 ? 'sem' : 'todos')
  const so = ver === 'sem'
  const some = so ? 'max-md:hidden' : ''   // no celular, nos que faltam, sobra lugar para o "Incluir NF"
  const linhas = so ? p.linhas.filter((l) => l.sem_nf) : p.linhas
  return (
    <Secao titulo="Pagamentos do mês">
      {p.linhas.length === 0 && <p className="text-suave">Nenhum pagamento neste mês.</p>}
      {p.linhas.length > 0 && (
        <>
          <Filtros rotulo="Quais pagamentos" atual={ver} onTrocar={setVer} opcoes={[['sem', `Sem NF · ${semNf}`], ['todos', `Todos · ${p.linhas.length}`]] as const} />
          {so && semNf === 0 && <p className="font-semibold text-verde">Todos os pagamentos do mês têm NF ✓</p>}
          <div className="overflow-x-auto rolagem">
            <table className="w-full text-sm" aria-label="Pagamentos do mês">
              <thead>
                <tr className="text-left border-b border-borda">
                  {['Data', 'Fornecedor', 'CNPJ', 'Descrição', 'Categoria', 'Forma', 'Valor', 'NF', ''].map((c) => (
                    <th key={c} className={`py-2 pr-3 whitespace-nowrap ${c === 'Valor' ? 'text-right' : ''} ${['Fornecedor', 'CNPJ', 'Categoria', 'Forma', 'NF'].includes(c) ? some : ''}`}>{c}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {linhas.map((l, i) => (
                  <Fragment key={i}>
                  <tr className={`border-b border-borda ${l.sem_nf && !so ? 'bg-amarelo/30' : ''}`}>
                    <td className="py-2 pr-3 whitespace-nowrap">{dataBr(l.data)}</td>
                    <td className={`py-2 pr-3 ${some}`}>{l.fornecedor ?? '—'}</td>
                    <td className={`py-2 pr-3 whitespace-nowrap ${some}`}>{formatarCnpj(l.cnpj)}</td>
                    <td className="py-2 pr-3">{l.descricao}{so && l.fornecedor && l.fornecedor !== l.descricao && <span className="block text-suave md:hidden" aria-hidden="true">{l.fornecedor}</span>}</td>
                    <td className={`py-2 pr-3 ${some}`}>{l.categoria}</td>
                    <td className={`py-2 pr-3 ${some}`}>{rotuloForma(l.forma)}{l.pago_por_socio && <span className="block text-suave">pago por {l.pago_por_socio}</span>}</td>
                    <td className="py-2 pr-3 text-right whitespace-nowrap">{formatarReais(l.valor)}</td>
                    <td className={`py-2 pr-3 whitespace-nowrap ${some}`}>
                      {l.sem_nf ? <strong>sem NF</strong> : l.nf ?? (l.valor_nf != null ? `NF do mês: ${formatarReais(l.valor_nf)}` : '')}
                    </td>
                    <td className="py-1 pr-3 text-right">
                      {podeNf(l) && notaDe !== l.id && (
                        <Botao variante="discreto" onClick={() => setNotaDe(l.id)}
                          aria-label={`${temNf(l) ? 'Editar' : 'Incluir'} NF de ${l.descricao ?? 'pagamento'}`}>{temNf(l) ? 'Editar NF' : 'Incluir NF'}</Botao>
                      )}
                    </td>
                  </tr>
                  {notaDe !== null && notaDe === l.id && (
                    <tr><td colSpan={9}>
                      <NotaPagamento l={l} aoVoltar={() => setNotaDe(null)} aoSalvar={() => { setNotaDe(null); recarregar() }} />
                    </td></tr>
                  )}
                  </Fragment>
                ))}
                {!so && <tr className="font-bold">
                  <th scope="row" colSpan={6} className="py-2 pr-3 text-left">Total pago no mês</th>
                  <td className="py-2 pr-3 text-right whitespace-nowrap">{formatarReais(p.total)}</td>
                  <td />
                  <td />
                </tr>}
                {!so && !!p.total_socio && ([
                  ['Pago pelo sócio (já está nas retiradas do extrato: não somar de novo)', p.total_socio],
                  ['Pago pela conta da empresa', Math.round((p.total - p.total_socio) * 100) / 100],
                ] as const).map(([t, v]) => (
                  <tr key={t}>
                    <th scope="row" colSpan={6} className="py-2 pr-3 text-left font-normal">{t}</th>
                    <td className="py-2 pr-3 text-right whitespace-nowrap">{formatarReais(v)}</td>
                    <td />
                    <td />
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
      <p className="text-sm text-suave">
        Tudo o que foi pago no mês, pela data do pagamento. O arquivo sai em “Baixar”, na aba Enviar no mês.
      </p>
    </Secao>
  )
}
