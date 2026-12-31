import { useMemo, useState } from 'react'
import { Link } from 'react-router'
import Botao from './Botao'
import ListaBusca from './ListaBusca'
import Secao from './SecaoRelatorio'
import { useCarregar } from './Carregavel'
import { listarClientes } from '../dados/clientes'
import { detalheCliente } from '../lib/planejamento'
import {
  carregarAtendimentosClientes, carregarReceitasParcerias, clientesComParceiro, definirReceitaParceria,
  desmarcarClienteDoParceiro, listarClientesDoParceiro, listarParceiros, marcarClienteDoParceiro, type Parceiro,
} from '../dados/parcerias'
import { rotuloMes } from '../lib/fechamento'
import { formatarReais } from '../lib/formatos'
import {
  abasClientesParceiro, abasReceitas, faltaParceiro, linhasConta, montarClientesParceiro, temConta, resumirReceitas, textoClientesParceiro, totalParceiro,
  type ReceitaParceria,
} from '../lib/parcerias'

const dataCurta = (d: string) => `${d.slice(8, 10)}/${d.slice(5, 7)}`

function LancarNf({ r, aoSalvar }: { r: ReceitaParceria; aoSalvar: () => void }) {
  const [aberto, setAberto] = useState(false)
  const [nf, setNf] = useState('')
  const [erro, setErro] = useState<string | null>(null)
  const [salvando, setSalvando] = useState(false)
  if (!aberto) {
    return <button type="button" className="botao-secundario min-h-11 px-3" onClick={() => setAberto(true)}>Lançar NF</button>
  }
  async function salvar() {
    if (!nf.trim()) { setErro('Digite o número da NF'); return }
    setSalvando(true)
    try {
      await definirReceitaParceria(r.id, r.parceiroId, nf.trim())
      aoSalvar()
    } catch (e) {
      setErro((e as Error).message)
      setSalvando(false)
    }
  }
  return (
    <div className="flex flex-wrap items-center gap-2">
      <input className="campo max-w-32" aria-label={`Número da NF de ${r.parceiro}`} value={nf} maxLength={60}
        onChange={(e) => setNf(e.target.value)} />
      <button type="button" className="botao-principal min-h-11 px-3" disabled={salvando} onClick={() => void salvar()}>Salvar</button>
      {erro && <span role="alert" className="text-erro font-semibold">{erro}</span>}
    </div>
  )
}

/** Receitas de parcerias (ex.: comissão da Petlove): as do mês, com a NF, e o acumulado do ano por parceiro. */
export function ReceitasParcerias({ mes }: { mes: string }) {
  const { dados, erro, recarregar } = useCarregar(() => carregarReceitasParcerias(mes).then((l) => ({ mes, l })), mes)
  const r = useMemo(() => (dados?.mes === mes ? resumirReceitas(dados.l, mes) : null), [dados, mes])
  const ano = mes.slice(0, 4)
  return (
    <Secao titulo="Receitas de parcerias" planilha={r ? { mes: rotuloMes(mes), abas: () => abasReceitas(r, ano) } : undefined}>
      {erro && <p role="alert" className="text-erro font-semibold">{erro}</p>}
      {!r && !erro && <p>Carregando…</p>}
      {r && (
        <>
          {r.doMes.length === 0 ? <p>Nenhuma receita de parceria em {rotuloMes(mes)}.</p> : (
            <div className="overflow-x-auto rolagem">
              <table className="w-full text-sm" aria-label="Receitas de parcerias do mês">
                <thead>
                  <tr className="text-left border-b border-borda">
                    {['Data', 'Parceiro', 'Descrição', 'Valor', 'NF'].map((c) => (
                      <th key={c} className={`py-2 pr-3 whitespace-nowrap ${c === 'Valor' ? 'text-right' : ''}`}>{c}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {r.doMes.map((l) => (
                    <tr key={l.id} className="border-b border-borda">
                      <td className="py-2 pr-3">{dataCurta(l.data)}</td>
                      <td className="py-2 pr-3">{l.parceiro}</td>
                      <td className="py-2 pr-3">{l.descricao ?? '—'}</td>
                      <td className="py-2 pr-3 text-right whitespace-nowrap">{formatarReais(l.valor)}</td>
                      <td className="py-2 pr-3">{l.nf ?? <LancarNf r={l} aoSalvar={recarregar} />}</td>
                    </tr>
                  ))}
                  <tr className="font-bold">
                    <th scope="row" colSpan={3} className="py-2 pr-3 text-left">Total do mês</th>
                    <td className="py-2 pr-3 text-right whitespace-nowrap">{formatarReais(r.totalMes)}</td>
                    <td />
                  </tr>
                </tbody>
              </table>
            </div>
          )}
          {r.semNf > 0 && <p className="font-semibold">{r.semNf === 1 ? '1 receita sem NF' : `${r.semNf} receitas sem NF`}: emita a nota para o parceiro e lance o número.</p>}
          {r.porParceiroAno.length > 0 && (
            <p aria-label="Acumulado do ano">
              <span className="font-semibold">Em {ano} até {rotuloMes(mes).split(' ')[0]}:</span>{' '}
              {r.porParceiroAno.map((p) => `${p.parceiro} ${formatarReais(p.total)}`).join(' · ')} · total {formatarReais(r.totalAno)}
            </p>
          )}
        </>
      )}
      <p className="text-sm text-suave">
        Lance a comissão em <Link className="underline" to={`/admin/receitas?mes=${mes.slice(0, 7)}`}>Outras receitas</Link>, no dia do depósito, escolhendo o parceiro.
      </p>
    </Secao>
  )
}

const ehAdriano = (p: Parceiro) => p.nome.trim().toLowerCase() === 'adriano'

/**
 * "Clientes Adriano" (específico do Studio, fora da produtização): o Carlos marca os clientes da parceria e todo mês
 * tira a lista dos atendimentos deles para mandar ao parceiro, que cobra os clientes e repassa o valor.
 */
export function ClientesDoParceiro({ mes }: { mes: string }) {
  const { dados: parceiros, erro: erroParceiros } = useCarregar(listarParceiros)
  const [escolha, setEscolhido] = useState<string | null>(null)
  const [erro, setErro] = useState<string | null>(null)
  const [copiadoEm, setCopiadoEm] = useState('')

  // só os parceiros do tipo "Relatório de clientes" (Thábata 20/12); padrão: o Adriano; sem ele, o primeiro
  const doTipo = parceiros?.filter((p) => p.tipo === 'clientes')
  const parceiro = doTipo?.find((p) => p.id === escolha) ?? doTipo?.find(ehAdriano) ?? doTipo?.find((p) => p.ativo) ?? null
  const escolhido = parceiro?.id ?? null
  const copiado = copiadoEm === `${escolhido}-${mes}`

  const { dados, erro: erroDados } = useCarregar(async () => {
    if (!escolhido) return null
    const clientes = await listarClientesDoParceiro(escolhido)
    const { atendimentos, ajustes, contas } = await carregarAtendimentosClientes(clientes.map((c) => c.id), mes)
    return { chave: `${escolhido}-${mes}`, clientes, linhas: montarClientesParceiro(clientes.map((c) => ({ id: c.id, nome: c.rotulo })), atendimentos, ajustes, mes, contas) }
  }, `${escolhido}-${mes}`)
  const atual = dados?.chave === `${escolhido}-${mes}` ? dados : null

  async function copiar() {
    if (!atual || !parceiro) return
    try {
      await navigator.clipboard.writeText(textoClientesParceiro(atual.linhas, parceiro.nome, rotuloMes(mes)))
      setCopiadoEm(`${escolhido}-${mes}`)
    } catch {
      setErro('Não deu para copiar. Tente de novo.')
    }
  }

  const titulo = parceiro ? `Clientes ${parceiro.nome}` : 'Clientes de parceiros'
  return (
    <Secao titulo={titulo} planilha={atual && parceiro && atual.linhas.length ? { mes: rotuloMes(mes), abas: () => abasClientesParceiro(atual.linhas, parceiro.nome) } : undefined}>
      {(erroParceiros || erroDados || erro) && <p role="alert" className="text-erro font-semibold">{erroParceiros ?? erroDados ?? erro}</p>}
      {parceiros && (
        <div className="max-w-sm">
          <ListaBusca rotulo="Parceiro" valor={escolhido} opcoes={parceiros.filter((p) => p.ativo && p.tipo === 'clientes').map((p) => ({ valor: p.id, rotulo: p.nome }))}
            onChange={(v) => setEscolhido(v)} />
        </div>
      )}
      {parceiro && !atual && !erroDados && <p>Carregando…</p>}
      {parceiro && atual && (
        <>
          {atual.clientes.length === 0 && <p>Nenhum cliente marcado ainda.</p>}
          {atual.clientes.length > 0 && atual.linhas.length === 0 && <p>Nenhum atendimento dos clientes {parceiro.nome} em {rotuloMes(mes)}.</p>}
          {atual.linhas.length > 0 && (
            <div className="overflow-x-auto rolagem">
              <table className="w-full text-sm" aria-label={`Atendimentos dos clientes ${parceiro.nome}`}>
                <thead>
                  <tr className="text-left border-b border-borda">
                    {['Cliente', 'Data', 'Pet', 'Serviços', 'Valor'].map((c) => (
                      <th key={c} className={`py-2 pr-3 whitespace-nowrap ${c === 'Valor' ? 'text-right' : ''}`}>{c}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {atual.linhas.map((l) => [
                    ...l.dias.flatMap((d) => d.pets.map((p, i) => (
                      <tr key={`${l.clienteId}-${d.data}-${i}`} className="border-b border-borda">
                        <td className="py-2 pr-3">{l.cliente}</td>
                        <td className="py-2 pr-3">{dataCurta(d.data)}</td>
                        <td className="py-2 pr-3">{p.pet}</td>
                        <td className="py-2 pr-3">{p.servicos.join(' + ')}</td>
                        <td className="py-2 pr-3 text-right whitespace-nowrap">{p.valor === null ? 'a confirmar' : formatarReais(p.valor)}</td>
                      </tr>
                    ))),
                    ...l.ajustes.map((a, i) => (
                      <tr key={`${l.clienteId}-aj-${i}`} className="border-b border-borda">
                        <td className="py-2 pr-3">{l.cliente}</td><td /><td />
                        <td className="py-2 pr-3">Ajuste: {a.motivo}</td>
                        <td className="py-2 pr-3 text-right whitespace-nowrap">{formatarReais(a.valor)}</td>
                      </tr>
                    )),
                    ...(l.dias.length || l.ajustes.length ? [
                      <tr key={`${l.clienteId}-total`} className="border-b border-borda font-semibold bg-fundo">
                        <td colSpan={4} className="py-2 pr-3">Total {l.cliente}{l.semPreco ? ' (falta preço)' : ''}</td>
                        <td className="py-2 pr-3 text-right whitespace-nowrap">{formatarReais(l.total)}</td>
                      </tr>] : []),
                    ...linhasConta(l).map(([t, v]) => (
                      <tr key={`${l.clienteId}-${t}`} className={`border-b border-borda ${t === 'Falta pagar' ? `font-semibold bg-fundo ${v > 0 ? 'text-erro' : 'text-verde'}` : ''}`}>
                        <td colSpan={4} className="py-2 pr-3">{t === 'Falta pagar' && v <= 0 ? `Pago ✓ ${l.cliente}` : `${t} · ${l.cliente}`}</td>
                        <td className="py-2 pr-3 text-right whitespace-nowrap">{formatarReais(v)}</td>
                      </tr>
                    )),
                  ])}
                  <tr className="font-bold">
                    <th scope="row" colSpan={4} className="py-2 pr-3 text-left">Total do mês</th>
                    <td className="py-2 pr-3 text-right whitespace-nowrap">{formatarReais(totalParceiro(atual.linhas))}</td>
                  </tr>
                  {atual.linhas.some(temConta) && (
                    <tr className="font-bold">
                      <th scope="row" colSpan={4} className="py-2 pr-3 text-left">Falta pagar ao todo</th>
                      <td className="py-2 pr-3 text-right whitespace-nowrap">{formatarReais(faltaParceiro(atual.linhas))}</td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          )}
          <div className="flex flex-wrap gap-2">
            {atual.linhas.length > 0 && (
              <button type="button" className="botao-secundario min-h-11 px-3" onClick={() => void copiar()}>{copiado ? 'Copiado' : 'Copiar texto'}</button>
            )}
          </div>
        </>
      )}
      <p className="text-sm text-suave">
        Atendimentos do mês dos clientes do parceiro e quem ainda deve de meses anteriores. O pago é o que foi marcado nas faturas. Copie ou baixe para mandar a ele. Os clientes de cada parceiro são marcados
        no Cadastro, no alto desta tela (botão “Clientes”).
      </p>
    </Secao>
  )
}

/** Marcar e tirar os clientes do parceiro (Cadastro de Equipe › Parceiros, Tata 20/12; a lista do mês só exibe). */
export function MarcarClientes({ parceiro, marcados, aoMudar }: { parceiro: Parceiro; marcados: { id: string; nome: string }[]; aoMudar: () => void }) {
  const { dados } = useCarregar(async () => {
    const [clientes, comParceiro] = await Promise.all([listarClientes(), clientesComParceiro()])
    return { clientes, comParceiro }
  }, marcados.length)
  const [erro, setErro] = useState<string | null>(null)
  const [ocupado, setOcupado] = useState(false)
  const opcoes = (dados?.clientes ?? [])
    .filter((c) => c.ativo && !dados?.comParceiro.has(c.id))
    // mesma busca da tela Clientes: nome, pet e casa/condomínio/bairro (Tata 20/12)
    .map((c) => ({ valor: c.id, rotulo: c.nome, detalhe: detalheCliente(c) || undefined }))

  async function mudar(acao: () => Promise<void>) {
    setOcupado(true)
    try {
      await acao()
      setErro(null)
      aoMudar()
    } catch (e) {
      setErro((e as Error).message)
    } finally {
      setOcupado(false)
    }
  }
  return (
    <div className="border-2 border-amarelo rounded-xl p-3 flex flex-col gap-3" role="group" aria-label={`Clientes ${parceiro.nome}`}>
      <div className="max-w-md">
        <ListaBusca rotulo="Adicionar cliente" valor={null} opcoes={opcoes} placeholder={dados ? 'Nome, pet, condomínio ou bairro' : 'Carregando…'}
          onChange={(v) => { if (v && !ocupado) void mudar(() => marcarClienteDoParceiro(v, parceiro.id)) }} />
      </div>
      {erro && <p role="alert" className="text-erro font-semibold">{erro}</p>}
      {marcados.length > 0 && (
        <ul className="flex flex-col gap-1" aria-label="Clientes marcados">
          {marcados.map((c) => (
            <li key={c.id} className="flex items-center justify-between gap-2 border-b border-borda py-1">
              <Link className="underline" to={`/admin/clientes/${c.id}`}>{c.nome}</Link>
              <Botao variante="secundario" disabled={ocupado} aria-label={`Tirar ${c.nome}`}
                onClick={() => void mudar(() => desmarcarClienteDoParceiro(c.id, parceiro.id))}>Tirar</Botao>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
