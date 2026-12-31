import { useState } from 'react'
import type { NotasFiscaisMes as Dados } from '../dados/relatorios'
import { rotuloMes } from '../lib/fechamento'
import { formatarReais } from '../lib/formatos'
import { linhasNotas, textoNotasFiscais } from '../lib/relatorios'
import Botao from './Botao'
import Secao from './SecaoRelatorio'

/** Notas fiscais do mês (U35), por competência. Não emite nada. Saiu de Relatórios (U86): fica só em Para o contador › NF dos clientes. */
export default function NotasFiscaisMes({ n }: { n: Dados }) {
  const [copiado, setCopiado] = useState(false)
  const [erroCopiar, setErroCopiar] = useState<string | null>(null)
  const semCpf = n.notas.filter((x) => x.sem_cpf).length
  async function copiar() {
    try {
      await navigator.clipboard.writeText(textoNotasFiscais(n, rotuloMes(n.mes)))
      setCopiado(true)
      setErroCopiar(null)
    } catch {
      setErroCopiar('Não deu para copiar. Tente de novo.')
    }
  }
  return (
    <Secao titulo="Notas fiscais do mês">
      {semCpf > 0 && <p className="font-semibold">{semCpf} {semCpf === 1 ? 'cliente marcado' : 'clientes marcados'} sem CPF/CNPJ (destacados em amarelo): preencha no cadastro.</p>}
      <div className="overflow-x-auto rolagem">
        <table className="w-full max-w-2xl text-sm" aria-label="Notas fiscais do mês">
          <thead>
            <tr className="text-left border-b border-borda">
              {['Nota', 'Tomador', 'CPF/CNPJ', 'Valor'].map((c) => (
                <th key={c} className={`py-2 pr-3 whitespace-nowrap ${c === 'Valor' ? 'text-right' : ''}`}>{c}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {linhasNotas(n).map((l) => (
              <tr key={l.nota} className={`border-b border-borda ${l.documento === 'sem CPF' ? 'bg-amarelo/30' : ''}`}>
                <td className="py-2 pr-3">{l.nota}</td>
                <td className="py-2 pr-3">{l.tomador}</td>
                <td className="py-2 pr-3 whitespace-nowrap">{l.documento === 'sem CPF' ? <strong>sem CPF</strong> : l.documento}</td>
                <td className="py-2 pr-3 text-right whitespace-nowrap">{formatarReais(l.valor)}</td>
              </tr>
            ))}
            <tr className="font-bold">
              <th scope="row" colSpan={3} className="py-2 pr-3 text-left">Total do mês</th>
              <td className="py-2 pr-3 text-right whitespace-nowrap">{formatarReais(n.total)}</td>
            </tr>
            {(n.fora ?? []).map((f) => (
              <tr key={f.parceiro} className="text-suave border-t border-borda">
                <th scope="row" colSpan={3} className="py-2 pr-3 text-left font-normal">Fora da NF: clientes de {f.parceiro} ({f.clientes})</th>
                <td className="py-2 pr-3 text-right whitespace-nowrap">{formatarReais(f.valor)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div>
        <Botao variante="secundario" onClick={() => void copiar()}>{copiado ? 'Copiado' : 'Copiar lista'}</Botao>
      </div>
      {erroCopiar && <p role="alert" className="text-erro font-semibold">{erroCopiar}</p>}
      <p className="text-sm text-suave">
        Serviços finalizados no mês: uma nota por cliente com “Emitir NF” e uma sem tomador com o resto. O app não
        emite a nota.
      </p>
    </Secao>
  )
}
