import { Fragment, useCallback, useEffect, useMemo, useState, type ReactNode } from 'react'
import Abas from '../componentes/Abas'
import { separarGrupo, SEPARADOR } from '../lib/categorias'
import { criarCategoriaGasto } from '../dados/cadastros'
import { Link, useSearchParams } from 'react-router'
import ContasPagar from './ContasPagar'
import Botao from '../componentes/Botao'
import BotaoFlutuante from '../componentes/BotaoFlutuante'
import BotaoPlanilha from '../componentes/BotaoPlanilha'
import CampoDinheiro from '../componentes/CampoDinheiro'
import EditarCompraCartao from '../componentes/EditarCompraCartao'
import ListaBusca from '../componentes/ListaBusca'
import {
  apagarLancamento, carregarDespesas, definirFaturamentoReferencia, salvarLancamento, type DespesasDoMes, type GastoCaixa, type Lancamento,
} from '../dados/despesas'
import {
  abasDespesas, mesDaDespesa, montarEnvio, PEDE_REFERENCIA, ROTULO_DIVISAO, parcelaDoLancamento, rotuloParcela, somarPorVan, type Divisao, type FormLancamento,
} from '../lib/despesas'
import { inicioMes, rotuloMes, somarMeses } from '../lib/fechamento'
import { formatarReais } from '../lib/formatos'
import { hojeSP } from '../lib/van'
import { definirPagamento, listarContasAPagar } from '../dados/contasPagar'
import { notaGastoCaixa } from '../dados/caixa'
import { FORMAS, textoSemNf, type FormaPagamento } from '../lib/contasPagar'
import { useCarregar } from '../componentes/Carregavel'
import { criarParceiro, definirReceitaParceria, listarParceiros } from '../dados/parcerias'

type Pagamento = { vencimento: string; pagoEm: string; forma: FormaPagamento | null; fornecedor: string | null; nf: string }
const pagamentoVazio: Pagamento = { vencimento: '', pagoEm: '', forma: null, fornecedor: null, nf: '' }

const diaMes = (data: string) => `${data.slice(8, 10)}/${data.slice(5, 7)}`

function formVazio(mes: string): FormLancamento {
  const hoje = hojeSP()
  return {
    tipo: 'despesa', data: inicioMes(hoje) === mes ? hoje : mes, categoria: null, descricao: '', valor: null,
    divisao: 'todas', vans: [null, null], valoresPorVan: {}, parcelas: 1,
  }
}

/** O lançamento como está, no formulário (para editar só ele: parcela 1 de 1). */
function formDe(l: Lancamento): FormLancamento {
  const vans = l.divisao === 'uma' || l.divisao === 'duas' ? l.rateio.map((r) => r.van_id) : []
  return {
    tipo: l.tipo, data: l.data, categoria: l.categoria_id, descricao: l.descricao ?? '', valor: l.valor, divisao: l.divisao,
    vans: [vans[0] ?? null, vans[1] ?? null],
    valoresPorVan: l.divisao === 'por_van' ? Object.fromEntries(l.rateio.map((r) => [r.van_id, r.valor])) : {},
    parcelas: 1,
  }
}
const pagamentoDe = (l: Lancamento): Pagamento => ({
  vencimento: l.vencimento ?? '', pagoEm: l.pago_em ?? '', forma: (l.forma_pagamento as FormaPagamento | null) ?? null,
  fornecedor: l.fornecedor_id ?? null, nf: l.nf ?? '',
})

/** Novo lançamento ou, com `editando`, editar um que já existe (Thábata 19/12: antes só dava para apagar). */
function NovoLancamento({ mes, d, aoSalvar, aoVoltar, editando = null, comissaoDe = null }: {
  mes: string; d: DespesasDoMes; aoSalvar: (foiPara: string | null) => void; aoVoltar: () => void; editando?: Lancamento | null
  /** "Lançar comissão" de Equipe › Parceiros: já abre como receita avulsa desse parceiro (Thábata 20/12) */
  comissaoDe?: { id: string; nome: string } | null
}) {
  const [f, setF] = useState<FormLancamento>(() => (editando ? formDe(editando)
    : comissaoDe ? { ...formVazio(mes), tipo: 'receita', descricao: `Comissão ${comissaoDe.nome}` } : formVazio(mes)))
  const [erro, setErro] = useState<string | null>(null)
  const [salvando, setSalvando] = useState(false)
  const [referencia, setReferencia] = useState<Record<string, number | null> | null>(null)
  const [pg, setPg] = useState<Pagamento>(() => (editando ? pagamentoDe(editando) : pagamentoVazio))
  // fornecedor marcado "não emite NF" (Cadastros): a despesa não pede NF e sai com o texto dele
  const fornecedorSemNf = d.fornecedores.find((x) => x.id === pg.fornecedor && x.usa_recibo) ?? null
  // receita de parceria (ex.: comissão da Petlove): parceiro e NF emitida para ele (Thábata 18/12)
  const [parceria, setParceria] = useState<{ parceiro: string | null; nf: string }>({ parceiro: comissaoDe?.id ?? null, nf: '' })
  const [versaoParceiros, setVersaoParceiros] = useState(0)
  const { dados: parceiros } = useCarregar(listarParceiros, versaoParceiros)
  async function novoParceiro(nome: string) {
    if (!nome.trim()) return
    try {
      const id = await criarParceiro(nome)
      setParceria((x) => ({ ...x, parceiro: id }))
      setVersaoParceiros((v) => v + 1)
    } catch (e) {
      setErro((e as Error).message)
    }
  }
  const ativas = d.vans.filter((v) => v.ativa)
  const opcoesVan = ativas.map((v) => ({ valor: v.id, rotulo: v.nome }))
  // categoria criada aqui mesmo ("Grupo › Nome"; sem grupo, fica sem grupo) entra na lista na hora (D-162)
  const [criadas, setCriadas] = useState<{ valor: string; rotulo: string }[]>([])
  const opcoesCategoria = [...d.categorias.filter((c) => c.ativa && c.uso !== 'van').map((c) => ({ valor: c.id, rotulo: c.nome })), ...criadas]
  async function criarCategoria(texto: string) {
    const { grupo, nome } = separarGrupo(texto)
    if (!nome) return
    try {
      const id = await criarCategoriaGasto(nome, 999, 'mes', grupo)
      setCriadas((x) => [...x, { valor: id, rotulo: grupo ? `${grupo}${SEPARADOR}${nome}` : nome }])
      setF((x) => ({ ...x, categoria: id }))
    } catch (e) {
      setErro((e as Error).message)
    }
  }
  const ehDas = d.categorias.find((c) => c.id === f.categoria)?.codigo === 'das'

  async function salvar() {
    // o DAS é dividido pelo banco (faturamento do mês anterior) e não se parcela. Ao editar: só esta parcela, no mês
    // em que está (o banco leva para o mês do vencimento/pagamento); o DAS vai pelo mês da data, como ao lançar.
    const base = editando ? { ...f, parcelas: 1 } : f
    const mesEnvio = editando && ehDas ? inicioMes(f.data) : mes
    const envio = montarEnvio(ehDas ? { ...base, divisao: 'todas', parcelas: 1 } : base, mesEnvio)
    if ('erro' in envio) { setErro(envio.erro); return }
    setErro(null)
    setSalvando(true)
    try {
      if (referencia) {
        for (const v of ativas) {
          const valor = referencia[v.id]
          if (valor == null || Number.isNaN(valor)) throw new Error(`Diga o faturamento de referência da ${v.nome}`)
          await definirFaturamentoReferencia(mes, v.id, valor)
        }
      }
      const id = editando ? await salvarLancamento(envio, editando.id) : await salvarLancamento(envio)
      if (f.tipo === 'receita' && (parceria.parceiro || parceria.nf.trim())) {
        await definirReceitaParceria(id, parceria.parceiro, parceria.nf.trim() || null)
      }
      // vencimento, paga em, forma, fornecedor e NF (U23); sem nada disso, a despesa fica paga na data.
      // Ao editar, grava sempre (dá para apagar o vencimento ou a NF).
      if (f.tipo === 'despesa' && (editando || pg.vencimento || pg.pagoEm || pg.forma || pg.fornecedor || pg.nf.trim())) {
        await definirPagamento(id, {
          vencimento: pg.vencimento || null, pagoEm: pg.pagoEm || (pg.vencimento ? null : f.data), forma: pg.forma,
          fornecedor: pg.fornecedor, nf: fornecedorSemNf ? null : pg.nf.trim() || null,
        })
      }
      // a despesa conta no mês do vencimento, ou no do pagamento se for paga antes (o banco aplica a regra;
      // aqui só avisa quando ela não fica no mês da tela). Mês de destino fechado: o banco a deixa neste mês.
      const foiPara = f.tipo === 'despesa' ? mesDaDespesa(f.data, pg.vencimento || null, pg.pagoEm || null) : mes
      aoSalvar(foiPara !== mes ? foiPara : null)
    } catch (e) {
      const msg = (e as Error).message
      if (msg === PEDE_REFERENCIA && !referencia) setReferencia({})
      setErro(msg)
    } finally {
      setSalvando(false)
    }
  }

  const escolherVan = (i: number, v: string | null) => setF({ ...f, vans: f.vans.map((x, k) => (k === i ? v : x)) })

  return (
    <fieldset className="border rounded p-4 flex flex-col gap-3 bg-white" aria-label={editando ? 'Editar lançamento' : 'Novo lançamento'}>
      {editando?.parcela_total && (
        <p className="text-sm font-semibold">Parcela {rotuloParcela(editando.parcela_numero, editando.parcela_total)}: a mudança vale só para esta parcela.</p>
      )}
      {!editando && (
        <ListaBusca rotulo="Tipo" valor={f.tipo} obrigatorio
          opcoes={[{ valor: 'despesa', rotulo: 'Despesa' }, { valor: 'receita', rotulo: 'Receita avulsa' }]}
          onChange={(v) => { if (v) setF({ ...f, tipo: v as typeof f.tipo, parcelas: 1 }) }} />
      )}
      <label className="flex flex-col gap-1">
        <span className="font-semibold">Data</span>
        <input type="date" className="campo" value={f.data} onChange={(e) => setF({ ...f, data: e.target.value })} />
      </label>
      {f.tipo === 'receita' && editando && (
        <p className="text-sm text-suave">Escolha o parceiro (cadastrado em Equipe › Parceiros).</p>
      )}
      {f.tipo === 'receita' && !editando && (
        <div className="grid gap-3 sm:grid-cols-2" role="group" aria-label="Parceria">
          <ListaBusca rotulo="Parceiro (opcional)" valor={parceria.parceiro} placeholder="Ex.: Petlove"
            opcoes={(parceiros ?? []).filter((x) => x.ativo && x.tipo === 'comissao').map((x) => ({ valor: x.id, rotulo: x.nome }))}
            onChange={(v) => setParceria({ ...parceria, parceiro: v })} onCriar={(t) => void novoParceiro(t)} />
          <label className="flex flex-col gap-1">
            <span className="font-semibold">NF emitida (opcional)</span>
            <input className="campo" value={parceria.nf} maxLength={60} onChange={(e) => setParceria({ ...parceria, nf: e.target.value })} />
            <span className="text-sm text-suave">Vazia: lance depois em Relatórios › Receitas de parcerias</span>
          </label>
        </div>
      )}
      {f.tipo === 'despesa' && (
        <ListaBusca rotulo="Fornecedor (opcional)" valor={pg.fornecedor}
          opcoes={d.fornecedores.filter((x) => x.ativo).map((x) => ({ valor: x.id, rotulo: x.nome }))}
          onChange={(v) => {
            setPg({ ...pg, fornecedor: v })
            const padrao = d.fornecedores.find((x) => x.id === v)?.categoria_id
            if (padrao && opcoesCategoria.some((c) => c.valor === padrao)) { setF({ ...f, categoria: padrao }); setReferencia(null) }
          }} />
      )}
      <ListaBusca rotulo={f.tipo === 'despesa' ? 'Categoria' : 'Categoria (opcional)'} opcoes={opcoesCategoria} valor={f.categoria}
        onChange={(v) => { setF({ ...f, categoria: v }); setReferencia(null) }} obrigatorio={f.tipo === 'despesa'}
        onCriar={(t) => void criarCategoria(t)} />
      <p className="text-sm text-suave -mt-2">Categoria nova: digite "Grupo › Nome" (ex.: Vans › Pneus) e toque em criar.</p>
      <label className="flex flex-col gap-1">
        <span className="font-semibold">Descrição</span>
        <input className="campo" value={f.descricao} maxLength={300} placeholder="Fornecedor, o que foi"
          onChange={(e) => setF({ ...f, descricao: e.target.value })} />
      </label>
      <CampoDinheiro rotulo="Valor" valor={f.valor} onChange={(v) => setF({ ...f, valor: v })} />

      {ehDas ? (
        <p className="text-sm">O DAS é dividido entre as vans pelo faturamento de cada uma no mês anterior.</p>
      ) : (
        <>
          <ListaBusca rotulo="Divisão" valor={f.divisao} obrigatorio
            opcoes={(Object.keys(ROTULO_DIVISAO) as Divisao[]).map((dv) => ({
              valor: dv, rotulo: dv === 'todas' ? `${ROTULO_DIVISAO.todas} (${ativas.length})` : ROTULO_DIVISAO[dv] }))}
            onChange={(v) => { if (v) setF({ ...f, divisao: v as Divisao }) }} />
          {(f.divisao === 'uma' || f.divisao === 'duas') && (
            <div className="grid gap-3 sm:grid-cols-2">
              <ListaBusca rotulo={f.divisao === 'uma' ? 'Van' : 'Primeira van'} opcoes={opcoesVan} valor={f.vans[0]}
                onChange={(v) => escolherVan(0, v)} obrigatorio />
              {f.divisao === 'duas' && (
                <ListaBusca rotulo="Segunda van" opcoes={opcoesVan} valor={f.vans[1]} onChange={(v) => escolherVan(1, v)} obrigatorio />
              )}
            </div>
          )}
          {f.divisao === 'por_van' && (
            <div className="grid gap-3 sm:grid-cols-3">
              {ativas.map((v) => (
                <CampoDinheiro key={v.id} rotulo={`Valor da ${v.nome}`} valor={f.valoresPorVan[v.id] ?? null}
                  onChange={(x) => setF({ ...f, valoresPorVan: { ...f.valoresPorVan, [v.id]: x } })} />
              ))}
            </div>
          )}
          {f.tipo === 'despesa' && !editando && (
            <label className="flex flex-col gap-1 max-w-40">
              <span className="font-semibold">Parcelas</span>
              <input type="number" className="campo" min={1} max={24} value={f.parcelas}
                onChange={(e) => setF({ ...f, parcelas: parseInt(e.target.value, 10) || 0 })} />
            </label>
          )}
        </>
      )}

      {f.tipo === 'despesa' && (
        <div className="grid gap-3 sm:grid-cols-2" role="group" aria-label="Pagamento">
          <label className="flex flex-col gap-1">
            <span className="font-semibold">Vencimento (opcional)</span>
            <input type="date" className="campo" value={pg.vencimento} onChange={(e) => setPg({ ...pg, vencimento: e.target.value })} />
          </label>
          <label className="flex flex-col gap-1">
            <span className="font-semibold">Paga em</span>
            <input type="date" className="campo" value={pg.pagoEm} onChange={(e) => setPg({ ...pg, pagoEm: e.target.value })} />
            <span className="text-sm text-suave">{pg.vencimento && !pg.pagoEm ? 'Vazio: fica em Contas a pagar' : 'Vazio: paga na data'}</span>
          </label>
          <ListaBusca rotulo="Forma de pagamento (opcional)" valor={pg.forma} opcoes={FORMAS}
            onChange={(v) => setPg({ ...pg, forma: v as FormaPagamento | null })} />
          {fornecedorSemNf ? (
            <p className="flex flex-col gap-1" role="note">
              <span className="font-semibold">NF</span>
              <span>Este fornecedor não emite NF: sai como "{textoSemNf(fornecedorSemNf)}".</span>
            </p>
          ) : (
            <label className="flex flex-col gap-1">
              <span className="font-semibold">Número da NF (opcional)</span>
              <input className="campo" value={pg.nf} maxLength={200} title="Mais de uma NF: separe por vírgula" onChange={(e) => setPg({ ...pg, nf: e.target.value })} />
            </label>
          )}
          <p className="text-sm text-suave sm:col-span-2">A conta entra no mês do vencimento; se for paga antes, no mês do pagamento.</p>
        </div>
      )}

      {referencia && (
        <div className="border-2 border-amarelo rounded p-3 flex flex-col gap-2" role="group" aria-label="Faturamento de referência">
          <p className="font-semibold">O mês anterior não tem faturamento no sistema. Digite o faturamento de referência de cada van
            ({rotuloMes(somarMeses(mes, -1))}); ele divide o DAS.</p>
          <div className="grid gap-3 sm:grid-cols-3">
            {ativas.map((v) => (
              <CampoDinheiro key={v.id} rotulo={`Faturamento da ${v.nome}`} valor={referencia[v.id] ?? null}
                onChange={(x) => setReferencia({ ...referencia, [v.id]: x })} />
            ))}
          </div>
        </div>
      )}

      {erro && <p role="alert" className="text-red-700 font-semibold">{erro}</p>}
      <div className="flex gap-2">
        <Botao onClick={salvar} disabled={salvando}>{referencia ? 'Salvar referência e lançar' : editando ? 'Salvar alterações' : 'Salvar'}</Botao>
        <Botao variante="secundario" onClick={aoVoltar}>Voltar</Botao>
      </div>
    </fieldset>
  )
}

function Apagar({ l, aoApagar, aoVoltar }: { l: Lancamento; aoApagar: () => void; aoVoltar: () => void }) {
  const [motivo, setMotivo] = useState('')
  const [seguintes, setSeguintes] = useState(false)
  const [erro, setErro] = useState<string | null>(null)
  async function apagar() {
    try {
      await apagarLancamento(l.id, motivo.trim() || 'Apagado pelo administrador', seguintes)
      aoApagar()
    } catch (e) {
      setErro((e as Error).message)
    }
  }
  return (
    <div className="flex flex-col gap-2 p-2 bg-gray-50" role="group" aria-label={`Apagar ${l.descricao ?? 'lançamento'}`}>
      <label className="flex flex-col gap-1">
        <span className="text-sm font-semibold">Motivo (opcional)</span>
        <input className="campo" value={motivo} maxLength={300} onChange={(e) => setMotivo(e.target.value)} />
      </label>
      {l.parcela_total && (
        <label className="flex items-center gap-2 min-h-11">
          <input type="checkbox" checked={seguintes} onChange={(e) => setSeguintes(e.target.checked)} />
          Apagar esta e as seguintes
        </label>
      )}
      {erro && <p role="alert" className="text-red-700 font-semibold">{erro}</p>}
      <div className="flex gap-2">
        <Botao variante="perigo" onClick={apagar}>Apagar</Botao>
        <Botao variante="secundario" onClick={aoVoltar}>Voltar</Botao>
      </div>
    </div>
  )
}

/** NF de um gasto do caixa da van: o Carlos completa depois (vale mesmo com o caixa ou o mês fechado; não mexe no saldo). */
function NotaGasto({ g, aoSalvar, aoVoltar }: { g: GastoCaixa; aoSalvar: () => void; aoVoltar: () => void }) {
  const [nf, setNf] = useState(g.nf ?? '')
  const [erro, setErro] = useState<string | null>(null)
  const [salvando, setSalvando] = useState(false)
  async function salvar() {
    setSalvando(true)
    try {
      await notaGastoCaixa(g.id, nf.trim())
      aoSalvar()
    } catch (e) {
      setErro((e as Error).message)
    } finally {
      setSalvando(false)
    }
  }
  return (
    <div className="flex flex-col gap-2 p-2 bg-gray-50" role="group" aria-label={`NF de ${g.descricao ?? 'gasto do caixa'}`}>
      <label className="flex flex-col gap-1 max-w-md">
        <span className="text-sm font-semibold">Número da NF</span>
        <input className="campo" value={nf} maxLength={200} title="Mais de uma NF: separe por vírgula" onChange={(e) => setNf(e.target.value)} />
      </label>
      <p className="text-sm text-suave">Com NF ou foto do cupom, vai para o contador.</p>
      {erro && <p role="alert" className="text-red-700 font-semibold">{erro}</p>}
      <div className="flex gap-2">
        <Botao onClick={salvar} disabled={salvando}>Salvar NF</Botao>
        <Botao variante="secundario" onClick={aoVoltar}>Voltar</Botao>
      </div>
    </div>
  )
}

/** O que aparece na coluna NF de uma despesa: o número, o texto do fornecedor que não emite NF, ou "sem NF" se já foi paga. */
function celulaNf(l: Lancamento, d: DespesasDoMes) {
  if (l.tipo !== 'despesa' || l.fatura_cartao_id) return l.nf ?? ''
  if (l.nf) return l.nf
  const fo = d.fornecedores.find((x) => x.id === l.fornecedor_id)
  if (fo?.usa_recibo) return <span className="text-suave">{textoSemNf(fo)}</span>
  return l.pago_em ? <span className="bg-aviso px-2 rounded">sem NF</span> : ''
}

/** Tabelas no estilo dos Relatórios (Tata 20/12): cabeçalho e linhas com borda, py-2 e espaço entre as colunas. */
const TABELA = 'w-full text-sm [&_th]:py-2 [&_th]:pr-3 [&_th]:whitespace-nowrap [&_td]:py-2 [&_td]:pr-3 [&_td]:align-top'

function DespesasDoMes({ abas }: { abas?: ReactNode }) {
  const [params, setParams] = useSearchParams()
  const mesAtual = inicioMes(hojeSP())
  const pedido = params.get('mes') ?? ''
  const mes = /^\d{4}-\d{2}$/.test(pedido) ? `${pedido}-01` : mesAtual
  const [d, setD] = useState<DespesasDoMes | null>(null)
  const [erro, setErro] = useState<string | null>(null)
  // ?receita=<parceiro> (Equipe › Parceiros › Lançar comissão) abre o formulário já como receita do parceiro
  const receitaDe = params.get('receita')
  const [novo, setNovo] = useState(!!receitaDe)
  const { dados: parceiros } = useCarregar(listarParceiros)
  const comissaoDe = receitaDe ? (parceiros ?? []).find((x) => x.id === receitaDe) ?? null : null
  const [apagando, setApagando] = useState<string | null>(null)
  const [editando, setEditando] = useState<string | null>(null)
  const [notaDe, setNotaDe] = useState<string | null>(null)
  const [foiPara, setFoiPara] = useState<string | null>(null)

  const carregar = useCallback(async () => {
    try {
      setD(await carregarDespesas(mes))
      setErro(null)
    } catch (e) {
      setErro((e as Error).message)
    }
  }, [mes])
  useEffect(() => {
    setD(null); setNovo((x) => x && !!receitaDe); setApagando(null); setEditando(null); setNotaDe(null); setFoiPara(null); void carregar()
  }, [carregar, receitaDe])

  const nomeCategoria = useMemo(() => new Map((d?.categorias ?? []).map((c) => [c.id, c.nome])), [d])
  const nomeFornecedor = useMemo(() => new Map((d?.fornecedores ?? []).map((f) => [f.id, f.nome])), [d])
  const vansColunas = useMemo(() => {
    if (!d) return []
    const usadas = new Set([...d.lancamentos.flatMap((l) => l.rateio.map((r) => r.van_id)), ...d.gastosCaixa.map((g) => g.van_id)])
    return d.vans.filter((v) => v.ativa || usadas.has(v.id))
  }, [d])

  const totais = useMemo(() => {
    if (!d) return null
    const despesas = somarPorVan(d.lancamentos.filter((l) => l.tipo === 'despesa').flatMap((l) => l.rateio))
    const caixa = somarPorVan(d.gastosCaixa)
    const receitas = somarPorVan(d.lancamentos.filter((l) => l.tipo === 'receita').flatMap((l) => l.rateio))
    return { despesas, caixa, receitas }
  }, [d])

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-end gap-4 justify-between">
        <div>
          <p className="text-sm text-suave">Mês de referência</p>
          <h1 className="font-titulo font-bold text-3xl uppercase">Despesas de {rotuloMes(mes)}</h1>
        </div>
        {/* Tata 20/12: "+ Despesa" no alto, ao lado do mês (notebook e tablet); no celular ele flutua no canto */}
        <div className="flex flex-wrap items-end gap-2">
          {d && !d.fechado && !novo && <Botao className="hidden md:inline-flex" onClick={() => setNovo(true)}>+ Nova despesa</Botao>}
          <label className="flex flex-col gap-1">
            <span className="text-sm font-semibold">Mês</span>
            <input type="month" className="campo" value={mes.slice(0, 7)}
              onChange={(e) => { if (e.target.value) setParams({ mes: e.target.value }) }} />
          </label>
        </div>
      </div>
      {abas}
      {/* Thábata 19/12: os avisos de contas a pagar ficam só no Painel (Avisos) e na própria aba A pagar */}

      {erro && <p role="alert" className="text-red-700 font-semibold">{erro}</p>}
      {!d && !erro && <p>Carregando…</p>}
      {d && (
        <>
          {d.fechado && (
            <p className="border-2 border-amarelo rounded p-3 font-semibold">Mês fechado: só leitura. Para alterar algo, reabra o mês no Fechamento.</p>
          )}
          {/* Tata 20/12: "Baixar planilha" no cabeçalho da tabela, depois da última van; sem lançamentos, fica aqui */}
          {d.lancamentos.length === 0 && <BotaoPlanilha relatorio="Despesas" mes={rotuloMes(mes)} abas={() => abasDespesas(d)} />}
          {!d.fechado && !novo && (
            <BotaoFlutuante aria-label="+ Nova despesa (celular)" onClick={() => { setNovo(true); window.scrollTo({ top: 0, behavior: 'smooth' }) }}>+ Nova despesa</BotaoFlutuante>
          )}
          {!d.fechado && novo && receitaDe && !parceiros && <p>Carregando…</p>}
          {!d.fechado && novo && !(receitaDe && !parceiros) && (
            <NovoLancamento key={comissaoDe?.id ?? 'novo'} mes={mes} d={d} comissaoDe={comissaoDe}
              aoVoltar={() => { setNovo(false); if (receitaDe) setParams({ mes: mes.slice(0, 7) }) }}
              aoSalvar={(para) => { setNovo(false); setFoiPara(para); if (receitaDe) setParams({ mes: mes.slice(0, 7) }); void carregar() }} />
          )}
          {foiPara && (
            <p role="status" className="border-2 border-amarelo rounded p-3 font-semibold">
              Lançada em {rotuloMes(foiPara)}: a conta entra no mês do vencimento (ou no mês do pagamento, se for paga antes).{' '}
              <Link className="underline" to={`?mes=${foiPara.slice(0, 7)}`}>Ver {rotuloMes(foiPara)}</Link>
            </p>
          )}
          <section aria-label="Lançamentos" className="overflow-x-auto">
            {d.lancamentos.length === 0 ? <p>Nenhum lançamento neste mês.</p> : (
              // Tata 20/12: tabela no estilo dos Relatórios (linhas com borda, espaço entre as colunas)
              <table className={TABELA}>
                <thead>
                  <tr className="text-left border-b border-borda">
                    <th>Data</th><th>Categoria</th><th>Descrição</th><th className="text-center">Parcela</th><th>NF</th>
                    <th className="text-right">Valor</th>
                    {vansColunas.map((v) => <th key={v.id} className="text-right whitespace-nowrap">{v.nome}</th>)}
                    <th className="text-right"><BotaoPlanilha relatorio="Despesas" mes={rotuloMes(mes)} abas={() => abasDespesas(d)} /></th>
                  </tr>
                </thead>
                <tbody>
                  {d.lancamentos.map((l) => (
                    <Fragment key={l.id}>
                      <tr className="border-b border-borda">
                        <td className="whitespace-nowrap">{diaMes(l.data)}</td>
                        <td>{l.tipo === 'receita' ? 'Receita avulsa' : nomeCategoria.get(l.categoria_id ?? '') ?? '—'}</td>
                        <td>{l.descricao ?? ''}{l.tipo === 'despesa' && !l.pago_em && l.vencimento && (
                          <span className="ml-1 text-sm font-semibold text-red-700">a pagar · vence {diaMes(l.vencimento)}</span>)}
                          {l.fornecedor_id && nomeFornecedor.get(l.fornecedor_id) && (
                            <span className="block text-suave">{nomeFornecedor.get(l.fornecedor_id)}</span>)}</td>
                        <td className="text-center whitespace-nowrap">{parcelaDoLancamento(l)}</td>
                        <td className="min-w-24">{celulaNf(l, d)}</td>
                        <td className="text-right whitespace-nowrap">{l.tipo === 'receita' ? '+ ' : ''}{formatarReais(l.valor)}</td>
                        {vansColunas.map((v) => {
                          const r = l.rateio.find((x) => x.van_id === v.id)
                          return <td key={v.id} className="text-right whitespace-nowrap">{r && r.valor > 0 ? formatarReais(r.valor) : ''}</td>
                        })}
                        <td className="text-right">
                          {l.fatura_cartao_id ? (
                            // compra do cartão: edita fornecedor, categoria, NF e van, ou divide (Thábata 20/12)
                            editando !== l.id && (
                              <div className="flex gap-2 justify-end">
                                <Botao variante="discreto" aria-label={`Editar ${l.descricao ?? 'compra'} ${diaMes(l.data)}`}
                                  onClick={() => { setEditando(l.id); setApagando(null); setNovo(false) }}>Editar</Botao>
                              </div>
                            )
                          ) : !d.fechado && apagando !== l.id && editando !== l.id && (
                            <div className="flex gap-2 justify-end">
                              <Botao variante="discreto" aria-label={`Editar ${l.descricao ?? 'lançamento'} ${diaMes(l.data)}`}
                                onClick={() => { setEditando(l.id); setApagando(null); setNovo(false) }}>Editar</Botao>
                              <Botao variante="discreto" aria-label={`Apagar ${l.descricao ?? 'lançamento'} ${diaMes(l.data)}`}
                                onClick={() => { setApagando(l.id); setEditando(null) }}>Apagar</Botao>
                            </div>
                          )}
                        </td>
                      </tr>
                      {apagando === l.id && (
                        <tr><td colSpan={7 + vansColunas.length}>
                          <Apagar l={l} aoVoltar={() => setApagando(null)} aoApagar={() => { setApagando(null); void carregar() }} />
                        </td></tr>
                      )}
                      {editando === l.id && l.fatura_cartao_id && (
                        <tr><td colSpan={7 + vansColunas.length} className="py-2">
                          <EditarCompraCartao l={l} fornecedores={d.fornecedores} categorias={d.categorias} vans={d.vans}
                            aoVoltar={() => setEditando(null)} aoSalvar={() => { setEditando(null); void carregar() }} />
                        </td></tr>
                      )}
                      {editando === l.id && !l.fatura_cartao_id && (
                        <tr><td colSpan={7 + vansColunas.length} className="py-2">
                          <NovoLancamento mes={mes} d={d} editando={l} aoVoltar={() => setEditando(null)}
                            aoSalvar={(para) => { setEditando(null); setFoiPara(para); void carregar() }} />
                        </td></tr>
                      )}
                    </Fragment>
                  ))}
                </tbody>
              </table>
            )}
          </section>

          <section aria-label="Do caixa das vans" className="overflow-x-auto">
            <h2 className="font-titulo font-bold text-xl uppercase">Do caixa das vans</h2>
            <p className="text-sm text-suave">Gastos do caixa das vans (entram sozinhos).{' '}
              <Link className="underline" to="/admin/caixas">Ver Caixa das vans</Link></p>
            {d.gastosCaixa.length === 0 ? <p>Nenhum gasto no caixa neste mês.</p> : (
              <table className={TABELA}>
                <thead><tr className="text-left border-b border-borda"><th>Data</th><th>Van</th><th>Categoria</th><th>Descrição</th><th>NF</th><th className="text-right">Valor</th><th /></tr></thead>
                <tbody>
                  {d.gastosCaixa.map((g) => (
                    <Fragment key={g.id}>
                      <tr className="border-b border-borda">
                        <td className="whitespace-nowrap">{diaMes(g.data)}</td>
                        <td>{d.vans.find((v) => v.id === g.van_id)?.nome ?? ''}</td>
                        <td>{nomeCategoria.get(g.categoria_id ?? '') ?? ''}</td>
                        <td>{g.descricao ?? ''}</td>
                        <td>{g.nf ?? ''}</td>
                        <td className="text-right whitespace-nowrap">{formatarReais(g.valor)}</td>
                        <td className="text-right">
                          {notaDe !== g.id && (
                            <Botao variante="discreto" aria-label={`${g.nf ? 'Editar' : 'Incluir'} NF de ${g.descricao ?? 'gasto'} ${diaMes(g.data)}`}
                              onClick={() => setNotaDe(g.id)}>{g.nf ? 'Editar NF' : 'Incluir NF'}</Botao>
                          )}
                        </td>
                      </tr>
                      {notaDe === g.id && (
                        <tr><td colSpan={7}>
                          <NotaGasto g={g} aoVoltar={() => setNotaDe(null)} aoSalvar={() => { setNotaDe(null); void carregar() }} />
                        </td></tr>
                      )}
                    </Fragment>
                  ))}
                </tbody>
              </table>
            )}
          </section>

          {totais && (
            <section aria-label="Totais por van" className="overflow-x-auto">
              <h2 className="font-titulo font-bold text-xl uppercase">Totais por van</h2>
              <table className={TABELA}>
                <thead><tr className="text-left border-b border-borda"><th />{vansColunas.map((v) => <th key={v.id} className="text-right">{v.nome}</th>)}</tr></thead>
                <tbody>
                  {([['Despesas lançadas', totais.despesas], ['Do caixa', totais.caixa]] as const).map(([rotulo, t]) => (
                    <tr key={rotulo} className="border-b border-borda"><td>{rotulo}</td>
                      {vansColunas.map((v) => <td key={v.id} className="text-right">{formatarReais(t[v.id] ?? 0)}</td>)}</tr>
                  ))}
                  <tr className="border-b border-borda font-bold"><td>Total de despesas</td>
                    {vansColunas.map((v) => (
                      <td key={v.id} className="text-right">{formatarReais(Math.round((totais.despesas[v.id] ?? 0) * 100 + (totais.caixa[v.id] ?? 0) * 100) / 100)}</td>
                    ))}</tr>
                  <tr><td>Receitas avulsas</td>
                    {vansColunas.map((v) => <td key={v.id} className="text-right">{formatarReais(totais.receitas[v.id] ?? 0)}</td>)}</tr>
                </tbody>
              </table>
            </section>
          )}
        </>
      )}
    </div>
  )
}

/**
 * Item 14 (Thábata 16/12): Despesas e Contas a pagar numa tela só, em duas abas, sem juntar as listas.
 * "Lançadas" = lançamentos e totais do mês; "A pagar" = contas por vencimento, com o pagar várias de uma vez.
 * A aba fica no endereço (?aba=a-pagar), e /admin/contas-a-pagar leva direto para ela. "A pagar" vem primeiro (Thábata 19/12).
 */
export default function Despesas() {
  const [params, setParams] = useSearchParams()
  const aPagar = params.get('aba') === 'a-pagar'
  function trocar(paraAPagar: boolean) {
    const p: Record<string, string> = {}
    const mes = params.get('mes')
    if (mes) p.mes = mes
    if (paraAPagar) p.aba = 'a-pagar'
    setParams(p)
  }
  // Tata 20/12 (opção A): abas sublinhadas logo embaixo do título, coladas na tabela; "A pagar" com o número de
  // contas em aberto (vermelho se alguma venceu). Erro na contagem não derruba a tela: a aba fica sem número.
  const { dados: abertas } = useCarregar(async () => (await listarContasAPagar()) ?? [])
  const hoje = hojeSP()
  const vencidas = (abertas ?? []).filter((c) => c.vencimento < hoje).length
  const rotuloAPagar = (
    <>
      A pagar
      {abertas && abertas.length > 0 && (
        <span aria-label={vencidas ? `(${abertas.length}, ${vencidas} vencida${vencidas === 1 ? '' : 's'})` : `(${abertas.length})`}
          className={`rounded-full px-2 text-xs text-white ${vencidas ? 'bg-erro' : 'bg-escuro'}`}>{abertas.length}</span>
      )}
    </>
  )
  const abas = (
    <Abas rotulo="Abas das despesas" abas={[['a-pagar', rotuloAPagar], ['lancadas', 'Lançadas']] as const}
      atual={aPagar ? 'a-pagar' : 'lancadas'} onTrocar={(v) => trocar(v === 'a-pagar')} />
  )
  return (
    <main className="p-4 flex flex-col gap-4 max-w-6xl">
      {aPagar ? <ContasPagar embutida abas={abas} /> : <DespesasDoMes abas={abas} />}
    </main>
  )
}
