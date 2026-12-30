import { useState, type FormEvent } from 'react'
import { detalheCliente } from '../lib/planejamento'
import { Link, useSearchParams } from 'react-router'
import Botao from '../componentes/Botao'
import CampoDinheiro from '../componentes/CampoDinheiro'
import { useCarregar } from '../componentes/Carregavel'
import ListaBusca from '../componentes/ListaBusca'
import SeletorMes from '../componentes/SeletorMes'
import { ClientesDoParceiro, MarcarClientes } from '../componentes/RelatorioParcerias'
import { listarSociosAcerto } from '../dados/acerto'
import { listarClientes } from '../dados/clientes'
import {
  apagarParceiro, ativarParceiro, definirDepositoParceiro, clientesComParceiro, criarParceiro, listarClientesDoParceiro, type Parceiro, estornarProdutoCliente, lancarProdutoCliente, listarParceiros, listarProdutosCliente,
  mudarTipoParceiro, renomearParceiro,
} from '../dados/parcerias'
import { TIPOS_PARCEIRO, type TipoParceiro } from '../lib/parcerias'
import { inicioMes, rotuloMes } from '../lib/fechamento'
import { formatarReais } from '../lib/formatos'
import { hojeSP } from '../lib/van'

/** Colunas fixas: nome | tipo | Lançar comissão | Editar, Desativar, Apagar (celular: um embaixo do outro). */
const LINHA = 'grid-cols-1 md:grid-cols-[minmax(0,1fr)_13rem_11rem_auto] items-center gap-x-3 gap-y-1'
const caixa = 'bg-white rounded-2xl border border-borda p-4 flex flex-col gap-3'
const dataSP = (iso: string) => new Date(iso).toLocaleDateString('pt-BR', { timeZone: 'America/Sao_Paulo', day: '2-digit', month: '2-digit' })

/**
 * Equipe › Parceiros (Thábata 20/12): cadastro dos parceiros (Petlove e outros), atalho para lançar a comissão
 * (receita do parceiro, em Outras receitas) e os produtos comprados para clientes, cobrados na fatura pelo mesmo valor.
 */
export default function Parceiros() {
  // Tata 20/12 (padrão das telas): "+ Novo parceiro" à direita do título abre o formulário
  const [criando, setCriando] = useState(false)
  // o mês vale para os produtos e para os clientes do parceiro
  const [params, setParams] = useSearchParams()
  const pedido = params.get('mes') ?? ''
  const mes = /^\d{4}-\d{2}$/.test(pedido) ? `${pedido}-01` : inicioMes(hojeSP())
  return (
    <main className="p-4 sm:p-6 flex flex-col gap-4 max-w-4xl w-full mx-auto">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="font-titulo font-bold text-3xl uppercase">Parceiros</h1>
        {!criando && <Botao onClick={() => setCriando(true)}>+ Novo parceiro</Botao>}
      </div>
      <SecaoParceiros criando={criando} aoFecharNovo={() => setCriando(false)} />
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-titulo font-bold text-2xl uppercase">Do mês · {rotuloMes(mes)}</h2>
        <SeletorMes mes={mes} onTrocar={(m) => setParams({ mes: m.slice(0, 7) })} />
      </div>
      <SecaoProdutos mes={mes} />
      {/* U86: saiu de Relatórios; a lista dos atendimentos dos clientes do parceiro fica só aqui */}
      <ClientesDoParceiro mes={mes} />
    </main>
  )
}

function SecaoParceiros({ criando, aoFecharNovo }: { criando: boolean; aoFecharNovo: () => void }) {
  const { dados, erro: erroCarga, recarregar } = useCarregar(async () => {
    const [parceiros, comParceiro] = await Promise.all([listarParceiros(), clientesComParceiro()])
    // quantos clientes marcados em cada parceiro (botão "Clientes (N)")
    const qtd = new Map<string, number>()
    for (const id of comParceiro.values()) qtd.set(id, (qtd.get(id) ?? 0) + 1)
    return parceiros.map((p) => ({ ...p, clientes: qtd.get(p.id) ?? 0 }))
  })
  const [abertoClientes, setAbertoClientes] = useState<string | null>(null)
  const [erro, setErro] = useState<string | null>(null)
  const [novo, setNovo] = useState('')
  const [tipoNovo, setTipoNovo] = useState<TipoParceiro>('comissao')
  const [editando, setEditando] = useState<{ id: string; nome: string } | null>(null)
  const mes = inicioMes(hojeSP()).slice(0, 7)

  async function rodar(fn: () => Promise<unknown>): Promise<boolean> {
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
    if (!novo.trim()) return
    if (await rodar(() => criarParceiro(novo, tipoNovo))) { setNovo(''); aoFecharNovo() }
  }
  async function salvarEdicao(e: FormEvent) {
    e.preventDefault()
    if (!editando?.nome.trim()) return
    if (await rodar(() => renomearParceiro(editando.id, editando.nome))) setEditando(null)
  }

  return (
    <section className={caixa} aria-labelledby="sec-parceiros">
      <h2 id="sec-parceiros" className="text-2xl font-bold">Cadastro</h2>
      <p className="text-suave">Tipo <b>Comissão</b>: o parceiro deposita comissão (ex.: Petlove); lance em "Lançar comissão" e veja o
        acumulado em <Link className="underline" to="/admin/relatorios?aba=resultados">Relatórios › Receitas de parcerias</Link>.
        Tipo <b>Relatório de clientes</b>: só para tirar a lista dos atendimentos dos clientes dele (ex.: Adriano), no fim desta tela.
        Em "Clientes" se diz também em que conta ele deposita.</p>
      {criando && <form onSubmit={criar} aria-label="Novo parceiro" className="flex flex-wrap items-end gap-2">
        <input className="campo flex-1" value={novo} maxLength={80} onChange={(e) => setNovo(e.target.value)}
          placeholder="Novo parceiro (ex.: Petlove)" aria-label="Nome do novo parceiro" />
        <span className="w-56">
          <ListaBusca rotulo="Tipo do novo parceiro" opcoes={TIPOS_PARCEIRO} valor={tipoNovo} obrigatorio
            onChange={(v) => { if (v) setTipoNovo(v as TipoParceiro) }} />
        </span>
        <Botao variante="voltar" onClick={() => { setNovo(''); aoFecharNovo() }}>Cancelar</Botao>
        <Botao type="submit">Salvar</Botao>
      </form>}
      {(erro || erroCarga) && <p role="alert" className="text-erro">{erro ?? erroCarga}</p>}
      {!dados && !erroCarga && <p className="text-suave">Carregando…</p>}
      <ul className="divide-y divide-borda rolagem">
        {(dados ?? []).map((p) => (
          <li key={p.id} className="py-1.5">
            {editando?.id === p.id ? (
              <form onSubmit={salvarEdicao} className="flex flex-wrap items-end gap-2" aria-label="Editar parceiro">
                <input className="campo flex-1" value={editando.nome} maxLength={80} aria-label="Novo nome"
                  onChange={(e) => setEditando({ ...editando, nome: e.target.value })} />
                <Botao type="submit">Salvar</Botao>
                <Botao variante="voltar" onClick={() => setEditando(null)}>Cancelar</Botao>
              </form>
            ) : (
              <div className={`${LINHA} grid`}>
                <span className={`col-span-full md:col-span-1 ${p.ativo ? 'font-semibold' : 'text-suave'}`}>{p.nome}{!p.ativo && ' · desativado'}</span>
                <span className="col-span-full md:col-span-1">
                  <ListaBusca semRotulo rotulo={`Tipo de ${p.nome}`} opcoes={TIPOS_PARCEIRO} valor={p.tipo} obrigatorio
                    onChange={(v) => { if (v && v !== p.tipo) void rodar(() => mudarTipoParceiro(p.id, v as TipoParceiro)) }} />
                </span>
                {/* coluna fixa: botões alinhados em todos os parceiros, com ou sem "Lançar comissão" (Tata 20/12) */}
                <span className="col-span-full md:col-span-1">
                  {p.tipo === 'clientes' && (
                    <Botao variante="secundario" className="w-full" aria-expanded={abertoClientes === p.id}
                      aria-label={`Clientes de ${p.nome} (${p.clientes})`}
                      onClick={() => setAbertoClientes((x) => (x === p.id ? null : p.id))}>
                      {abertoClientes === p.id ? 'Fechar' : `Clientes (${p.clientes})`}
                    </Botao>
                  )}
                  {p.ativo && p.tipo === 'comissao' && (
                    <Link to={`/admin/receitas?mes=${mes}&receita=${p.id}`} className="botao-secundario inline-flex items-center justify-center no-underline w-full">
                      Lançar comissão
                    </Link>
                  )}
                </span>
                <span className="col-span-full md:col-span-1 flex gap-2 md:justify-end">
                  <Botao variante="discreto" className="w-24" aria-label={`Editar ${p.nome}`}
                    onClick={() => setEditando({ id: p.id, nome: p.nome })}>Editar</Botao>
                  <Botao variante="discreto" className="w-24" aria-label={`${p.ativo ? 'Desativar' : 'Reativar'} ${p.nome}`}
                    onClick={() => rodar(() => ativarParceiro(p.id, !p.ativo))}>{p.ativo ? 'Desativar' : 'Reativar'}</Botao>
                  <Botao variante="discreto" className="w-24" aria-label={`Apagar ${p.nome}`}
                    onClick={() => { if (window.confirm(`Apagar o parceiro "${p.nome}"?`)) void rodar(() => apagarParceiro(p.id)) }}>Apagar</Botao>
                </span>
              </div>
            )}
            {abertoClientes === p.id && p.tipo === 'clientes' && <ClientesDoParceiroEditar parceiro={p} aoMudar={recarregar} />}
          </li>
        ))}
        {dados && dados.length === 0 && <li className="py-2 text-suave">Nenhum parceiro cadastrado.</li>}
      </ul>
    </section>
  )
}

function SecaoProdutos({ mes }: { mes: string }) {
  const mesAtual = inicioMes(hojeSP())
  const { dados: clientes } = useCarregar(listarClientes)
  const [versao, setVersao] = useState(0)
  const { dados: produtos, erro: erroCarga } = useCarregar(() => listarProdutosCliente(mes), `${mes}|${versao}`)
  const [f, setF] = useState<{ cliente: string | null; descricao: string; valor: number | null }>({ cliente: null, descricao: '', valor: null })
  const [erro, setErro] = useState<string | null>(null)
  const [salvando, setSalvando] = useState(false)
  const futuro = mes > mesAtual

  async function rodar(fn: () => Promise<unknown>): Promise<boolean> {
    setErro(null)
    setSalvando(true)
    try {
      await fn()
      setVersao((v) => v + 1)
      return true
    } catch (e) {
      setErro((e as Error).message)
      return false
    } finally {
      setSalvando(false)
    }
  }
  async function lancar(e: FormEvent) {
    e.preventDefault()
    if (!f.cliente) { setErro('Escolha o cliente'); return }
    if (!f.descricao.trim()) { setErro('Diga qual é o produto'); return }
    if (f.valor == null || Number.isNaN(f.valor) || f.valor <= 0) { setErro('Diga o valor do produto'); return }
    const { cliente, valor, descricao } = f
    if (await rodar(() => lancarProdutoCliente(cliente, mes, valor, descricao.trim()))) setF({ cliente: null, descricao: '', valor: null })
  }

  const lista = produtos ?? []
  const total = lista.reduce((s, p) => s + p.valor, 0)

  return (
    <section className={caixa} aria-labelledby="sec-produtos">
      <h2 id="sec-produtos" className="text-2xl font-bold">Produtos comprados para clientes</h2>
      <p className="text-suave">O Studio compra para o cliente (ex.: ração) e ele paga o mesmo valor na fatura do mês. Sai na cobrança
        como "Produto: …". É reembolso: não entra no faturamento nem nas notas fiscais do mês.</p>
      {futuro ? (
        <p className="text-suave">{rotuloMes(mes)} ainda não começou.</p>
      ) : (
        <form onSubmit={lancar} aria-label="Novo produto para cliente" className="grid gap-3 sm:grid-cols-[2fr_2fr_1fr_auto] sm:items-end">
          <ListaBusca rotulo="Cliente" valor={f.cliente} obrigatorio
            opcoes={(clientes ?? []).filter((c) => c.ativo).map((c) => ({ valor: c.id, rotulo: c.nome, detalhe: detalheCliente(c) }))}
            onChange={(v) => setF({ ...f, cliente: v })} />
          <label className="flex flex-col gap-1">
            <span className="font-semibold">Produto</span>
            <input className="campo" value={f.descricao} maxLength={200} placeholder="Ex.: Ração Golden 15 kg"
              onChange={(e) => setF({ ...f, descricao: e.target.value })} />
          </label>
          <CampoDinheiro rotulo="Valor" valor={f.valor} onChange={(v) => setF({ ...f, valor: v })} />
          <Botao type="submit" disabled={salvando}>Lançar na fatura</Botao>
        </form>
      )}
      {(erro || erroCarga) && <p role="alert" className="text-erro">{erro ?? erroCarga}</p>}
      {!produtos && !erroCarga && <p className="text-suave">Carregando…</p>}
      {produtos && lista.length === 0 && <p className="text-suave">Nenhum produto em {rotuloMes(mes)}.</p>}
      {lista.length > 0 && (
        <div className="rolagem"><table className="w-full text-sm">
          <thead>
            <tr className="text-left text-suave border-b border-borda">
              <th className="py-1 font-semibold">Dia</th><th className="font-semibold">Cliente</th><th className="font-semibold">Produto</th>
              <th className="font-semibold text-right">Valor</th><th />
            </tr>
          </thead>
          <tbody className="divide-y divide-borda">
            {lista.map((p) => (
              <tr key={p.id} className={p.estornado || p.estornoDe ? 'text-suave' : ''}>
                <td className="py-1.5">{dataSP(p.data)}</td>
                <td><Link className="underline" to={`/admin/clientes/${p.clienteId}`}>{p.cliente}</Link></td>
                <td className={p.estornado ? 'line-through' : ''}>{p.estornoDe ? `Estorno: ${p.descricao}` : p.descricao}</td>
                <td className="text-right whitespace-nowrap">{formatarReais(p.valor)}</td>
                <td className="text-right">
                  {!p.estornoDe && !p.estornado && (
                    <Botao variante="discreto" disabled={salvando} aria-label={`Estornar ${p.descricao} de ${p.cliente}`}
                      onClick={() => { if (window.confirm(`Estornar "${p.descricao}" de ${p.cliente}? A fatura recebe o valor contrário.`)) void rodar(() => estornarProdutoCliente(p.id)) }}>
                      Estornar
                    </Botao>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr className="border-t border-borda font-semibold">
              <td colSpan={3} className="py-1.5">Total do mês</td>
              <td className="text-right whitespace-nowrap">{formatarReais(total)}</td><td />
            </tr>
          </tfoot>
        </table></div>
      )}
    </section>
  )
}

/** Em que conta o parceiro deposita; na de um sócio, o total do relatório entra sozinho em Retirada dos sócios (Tata 30/12). */
function ContaDoParceiro({ parceiro, aoMudar }: { parceiro: Parceiro; aoMudar: () => void }) {
  const { dados: socios, erro } = useCarregar(listarSociosAcerto)
  const [falha, setFalha] = useState<string | null>(null)
  if (erro) return <p role="alert" className="text-erro">{erro}</p>
  if (!socios) return null
  return (
    <div className="max-w-md">
      <ListaBusca rotulo={`${parceiro.nome} deposita na conta de`} obrigatorio valor={parceiro.recebe_socio_id ?? 'empresa'}
        opcoes={[{ valor: 'empresa', rotulo: 'Empresa' }, ...socios.filter((s) => s.ativo || s.id === parceiro.recebe_socio_id).map((s) => ({ valor: s.id, rotulo: s.nome }))]}
        onChange={(v) => {
          if (!v || v === (parceiro.recebe_socio_id ?? 'empresa')) return
          definirDepositoParceiro(parceiro.id, v === 'empresa' ? null : v).then(() => { setFalha(null); aoMudar() }, (e: Error) => setFalha(e.message))
        }} />
      {parceiro.recebe_socio_id && <p className="text-sm text-suave">O total do relatório do mês entra sozinho em Financeiro › Retirada dos sócios.</p>}
      {falha && <p role="alert" className="text-erro font-semibold">{falha}</p>}
    </div>
  )
}

/** Clientes do parceiro do tipo "Relatório de clientes" (ex.: Adriano): marcar e tirar aqui; o relatório só exibe (Tata 20/12). */
function ClientesDoParceiroEditar({ parceiro, aoMudar }: { parceiro: Parceiro; aoMudar: () => void }) {
  const [versao, setVersao] = useState(0)
  const { dados, erro } = useCarregar(() => listarClientesDoParceiro(parceiro.id), `${parceiro.id}|${versao}`)
  if (erro) return <p role="alert" className="text-erro">{erro}</p>
  if (!dados) return <p className="text-suave">Carregando…</p>
  return (
    <div className="mt-2 flex flex-col gap-3">
      <ContaDoParceiro parceiro={parceiro} aoMudar={aoMudar} />
      <MarcarClientes parceiro={parceiro} marcados={dados} aoMudar={() => { setVersao((v) => v + 1); aoMudar() }} />
    </div>
  )
}
