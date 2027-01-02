import { useState } from 'react'
import Botao from './Botao'
import CampoDinheiro from './CampoDinheiro'
import { useCarregar } from './Carregavel'
import EscolhaAcerto from './EscolhaAcerto'
import ListaBusca from './ListaBusca'
import { definirAcerto } from '../dados/acerto'
import type { Acerto } from '../lib/acerto'
import { criarCategoriaGasto } from '../dados/cadastros'
import { definirPagamento } from '../dados/contasPagar'
import { apagarLancamento, definirFaturamentoReferencia, definirPrestadorNota, salvarLancamento, type DespesasDoMes, type Lancamento } from '../dados/despesas'
import { criarParceiro, definirReceitaParceria, listarParceiros } from '../dados/parcerias'
import { separarGrupo, SEPARADOR } from '../lib/categorias'
import { FORMAS, textoSemNf, type FormaPagamento } from '../lib/contasPagar'
import {
  mesDaDespesa, montarEnvio, PEDE_REFERENCIA, ROTULO_DIVISAO, rotuloParcela, type Divisao, type FormLancamento, type TipoLancamento,
} from '../lib/despesas'
import { inicioMes, rotuloMes, somarMeses } from '../lib/fechamento'
import { hojeSP } from '../lib/van'

type Pagamento = { vencimento: string; pagoEm: string; forma: FormaPagamento | null; fornecedor: string | null; nf: string }
const pagamentoVazio: Pagamento = { vencimento: '', pagoEm: '', forma: null, fornecedor: null, nf: '' }

function formVazio(mes: string, tipo: TipoLancamento): FormLancamento {
  const hoje = hojeSP()
  return {
    tipo, data: inicioMes(hoje) === mes ? hoje : mes, categoria: null, descricao: '', valor: null,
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

/**
 * Novo lançamento ou, com `editando`, editar um que já existe (Thábata 19/12: antes só dava para apagar).
 * O tipo vem da tela: Despesas lança despesa, Outras receitas lança receita (Tata 23/12).
 */
export function NovoLancamento({ tipo, mes, d, aoSalvar, aoVoltar, editando = null, comissaoDe = null }: {
  tipo: TipoLancamento; mes: string; d: DespesasDoMes; aoSalvar: (foiPara: string | null) => void; aoVoltar: () => void; editando?: Lancamento | null
  /** "Lançar comissão" de Equipe › Parceiros: já abre como receita desse parceiro (Thábata 20/12) */
  comissaoDe?: { id: string; nome: string } | null
}) {
  const [f, setF] = useState<FormLancamento>(() => (editando ? formDe(editando)
    : comissaoDe ? { ...formVazio(mes, tipo), descricao: `Comissão ${comissaoDe.nome}` } : formVazio(mes, tipo)))
  const [erro, setErro] = useState<string | null>(null)
  const [salvando, setSalvando] = useState(false)
  const [referencia, setReferencia] = useState<Record<string, number | null> | null>(null)
  const [pg, setPg] = useState<Pagamento>(() => (editando ? pagamentoDe(editando) : pagamentoVazio))
  // fornecedor marcado "não emite NF" (Cadastros): a despesa não pede NF e sai com o texto dele
  const fornecedorSemNf = d.fornecedores.find((x) => x.id === pg.fornecedor && x.usa_recibo) ?? null
  // quem paga e de quem é a conta (Tata 30/12)
  const [acerto, setAcerto] = useState<{ acerto: Acerto | null; socio: string | null }>({ acerto: editando?.acerto ?? null, socio: editando?.acerto_socio_id ?? null })
  // Pix feito a um prestador para ele pagar a conta: soma na nota fiscal dele (Tata 02/01)
  const [prestadorNota, setPrestadorNota] = useState<string | null>(editando?.prestador_nota_id ?? null)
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
      if (f.tipo === 'despesa' && (acerto.acerto !== (editando?.acerto ?? null) || acerto.socio !== (editando?.acerto_socio_id ?? null))) {
        await definirAcerto(id, acerto.acerto, acerto.socio)
      }
      if (f.tipo === 'despesa' && prestadorNota !== (editando?.prestador_nota_id ?? null)) await definirPrestadorNota(id, prestadorNota)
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
      <label className="flex flex-col gap-1">
        <span className="font-semibold">Data</span>
        <input type="date" className="campo" value={f.data} onChange={(e) => setF({ ...f, data: e.target.value })} />
      </label>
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
      {/* a categoria só organiza as despesas; nenhum relatório usa a da receita */}
      {f.tipo === 'despesa' && (
        <>
          <ListaBusca rotulo="Categoria" opcoes={opcoesCategoria} valor={f.categoria}
            onChange={(v) => { setF({ ...f, categoria: v }); setReferencia(null) }} obrigatorio
            onCriar={(t) => void criarCategoria(t)} />
          <p className="text-sm text-suave -mt-2">Categoria nova: digite "Grupo › Nome" (ex.: Vans › Pneus) e toque em criar.</p>
        </>
      )}
      <label className="flex flex-col gap-1">
        <span className="font-semibold">Descrição</span>
        <input className="campo" value={f.descricao} maxLength={300} placeholder={f.tipo === 'despesa' ? 'Fornecedor, o que foi' : 'De quem e o que foi (ex.: Reembolso João: toalhas)'}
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

      {f.tipo === 'despesa' && !ehDas && (
        <EscolhaAcerto socios={d.socios ?? []} acerto={acerto.acerto} socioId={acerto.socio}
          onChange={(a, socio) => setAcerto({ acerto: a, socio })} />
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
          {!ehDas && (
            <div className="flex flex-col gap-1 sm:col-span-2">
              <ListaBusca rotulo="Pix para qual prestador? (opcional)" valor={prestadorNota} placeholder="Só se um prestador pagou por vocês"
                opcoes={(d.prestadores ?? []).filter((x) => (x.ativo && x.emite_nf) || x.id === prestadorNota).map((x) => ({ valor: x.id, rotulo: x.nome }))}
                onChange={setPrestadorNota} />
              <span className="text-sm text-suave">O valor soma na nota fiscal do prestador, sem mexer no pagamento da semana.{f.parcelas > 1 ? ' Vale só para a primeira parcela.' : ''}</span>
            </div>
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

      {erro && <p role="alert" className="text-erro font-semibold">{erro}</p>}
      <div className="flex gap-2">
        <Botao onClick={salvar} disabled={salvando}>{referencia ? 'Salvar referência e lançar' : editando ? 'Salvar alterações' : 'Salvar'}</Botao>
        <Botao variante="voltar" onClick={aoVoltar}>Voltar</Botao>
      </div>
    </fieldset>
  )
}

export function ApagarLancamento({ l, aoApagar, aoVoltar }: { l: Lancamento; aoApagar: () => void; aoVoltar: () => void }) {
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
    <div className="flex flex-col gap-2 p-2 bg-neutro-fundo" role="group" aria-label={`Apagar ${l.descricao ?? 'lançamento'}`}>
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
      {erro && <p role="alert" className="text-erro font-semibold">{erro}</p>}
      <div className="flex gap-2">
        <Botao variante="perigo" onClick={apagar}>Apagar</Botao>
        <Botao variante="voltar" onClick={aoVoltar}>Voltar</Botao>
      </div>
    </div>
  )
}
