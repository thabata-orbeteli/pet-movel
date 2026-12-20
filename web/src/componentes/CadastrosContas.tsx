// Cadastros de Fornecedores e Contas fixas (U23), mostrados em Cadastros.
import { useEffect, useRef, useState, type FormEvent } from 'react'
import Botao from './Botao'
import CampoDinheiro from './CampoDinheiro'
import { useCarregar } from './Carregavel'
import ListaBusca from './ListaBusca'
import * as cad from '../dados/cadastros'
import {
  criarContaFixa, criarFornecedor, editarContaFixa, editarFornecedor, importarFornecedores, listarContasFixas, listarFornecedores,
  type ContaFixa, type ContaFixaForm, type DivisaoFixa, type Fornecedor,
} from '../dados/contasPagar'
import { useNomePeloCnpj } from '../lib/consultaCnpj'
import { formatarDocumento, lerDocumento, lerFornecedores, opcoesComecaEm, rotuloMesAno, textoSemNf } from '../lib/contasPagar'
import { hojeSP } from '../lib/van'
import { lerXlsx } from '../lib/faturaCartao'
import { formatarReais } from '../lib/formatos'

const caixa = 'bg-white rounded-2xl border border-borda p-4 flex flex-col gap-3'

/** Categorias que servem para despesa do mês (sem DAS, que tem divisão própria). */
async function carregarBase() {
  const [fornecedores, categorias, vans] = await Promise.all([listarFornecedores(), cad.listarCategoriasGasto(), cad.listarVans()])
  return { fornecedores, categorias: categorias.filter((c) => c.uso !== 'van' && c.codigo !== 'das').map((c) => ({ ...c, nome: c.rotulo })), vans }
}

function useAcao(depois: () => void) {
  const [erro, setErro] = useState<string | null>(null)
  async function rodar(fn: () => Promise<unknown>): Promise<boolean> {
    setErro(null)
    try {
      await fn()
      depois()
      return true
    } catch (e) {
      setErro((e as Error).message)
      return false
    }
  }
  return { erro, setErro, rodar }
}

// ---------------------------------------------------------------- fornecedores
/** Colunas fixas da lista de fornecedores, no estilo de Categorias de gasto (celular: nome em cima, o resto embaixo). */
const LINHA_FORN = 'grid-cols-[minmax(0,1fr)_auto] md:grid-cols-[minmax(0,1fr)_11rem_9rem_12rem] items-center gap-x-3 gap-y-1'

export function SecaoFornecedores() {
  const { dados, erro: erroCarga, recarregar } = useCarregar(carregarBase)
  const { erro, setErro, rodar } = useAcao(recarregar)
  const [form, setForm] = useState<{ id: string | null; nome: string; cnpj: string; categoria: string | null; recibo: boolean; texto: string } | null>(null)
  const nomeCat = new Map((dados?.categorias ?? []).map((c) => [c.id, c.nome]))
  const [msgPlanilha, setMsgPlanilha] = useState<string | null>(null)
  // U39: CNPJ digitado sugere o nome (só preenche Nome vazio ou ainda com a sugestão anterior; a pessoa pode trocar)
  const sugestao = useNomePeloCnpj(form?.cnpj ?? '')
  const ultimaSugestao = useRef<string | null>(null)
  useEffect(() => {
    if (!sugestao) return
    setForm((f) => (f && (!f.nome.trim() || f.nome === ultimaSugestao.current) ? { ...f, nome: sugestao } : f))
    ultimaSugestao.current = sugestao
  }, [sugestao])

  async function subirPlanilha(arquivo: File | undefined) {
    setMsgPlanilha(null)
    if (!arquivo) return
    let linhas
    try {
      linhas = lerFornecedores(lerXlsx(new Uint8Array(await arquivo.arrayBuffer())))
    } catch (e) {
      setErro((e as Error).message)
      return
    }
    await rodar(async () => {
      const r = await importarFornecedores(linhas)
      setMsgPlanilha(`${r.novos} novos, ${r.atualizados} completados, ${r.iguais} já estavam iguais.`)
    })
  }

  async function salvar(e: FormEvent) {
    e.preventDefault()
    if (!form) return
    if (!form.nome.trim()) { setErro('Diga o nome'); return }
    const doc = lerDocumento(form.cnpj)
    if ('erro' in doc) { setErro(doc.erro); return }
    const f = { nome: form.nome.trim(), cnpj: doc.valor, categoria_id: form.categoria, usa_recibo: form.recibo,
      sem_nf_texto: form.recibo ? form.texto.trim() || 'Relatório' : null }
    if (await rodar(() => (form.id ? editarFornecedor(form.id, f) : criarFornecedor(f)))) setForm(null)
  }

  return (
    <section className={caixa} aria-labelledby="sec-fornecedores">
      {/* Tata 20/12: layout arrumado: "+ Fornecedor" ao lado do título (como "+ Van"), planilha numa linha própria, lista em colunas */}
      <div className="flex items-center justify-between gap-3">
        <h2 id="sec-fornecedores" className="text-2xl font-bold">Fornecedores</h2>
        {!form && <Botao variante="secundario" onClick={() => setForm({ id: null, nome: '', cnpj: '', categoria: null, recibo: false, texto: '' })}>+ Fornecedor</Botao>}
      </div>
      {erroCarga && <p role="alert" className="text-red-700">{erroCarga}</p>}
      {form ? (
        <form onSubmit={salvar} className="flex flex-col gap-3" aria-label="Fornecedor">
          <label className="flex flex-col gap-1">
            <span className="font-semibold">Nome</span>
            <input className="campo" value={form.nome} maxLength={120} onChange={(e) => setForm({ ...form, nome: e.target.value })} />
          </label>
          <label className="flex flex-col gap-1">
            <span className="font-semibold">CNPJ (ou CPF)</span>
            <input className="campo" inputMode="numeric" value={form.cnpj} onChange={(e) => setForm({ ...form, cnpj: e.target.value })} />
          </label>
          <ListaBusca rotulo="Categoria padrão (opcional)" valor={form.categoria}
            opcoes={(dados?.categorias ?? []).filter((c) => c.ativa || c.id === form.categoria).map((c) => ({ valor: c.id, rotulo: c.nome }))}
            onChange={(v) => setForm({ ...form, categoria: v })} />
          <label className="flex items-center gap-2 min-h-11">
            <input type="checkbox" checked={form.recibo} onChange={(e) => setForm({ ...form, recibo: e.target.checked })} />
            Não emite NF
          </label>
          {form.recibo && (
            <label className="flex flex-col gap-1">
              <span className="font-semibold">No lugar da NF</span>
              <input className="campo" maxLength={60} value={form.texto} placeholder="Relatório"
                onChange={(e) => setForm({ ...form, texto: e.target.value })} />
              <span className="text-sm text-suave">Sai na coluna NF da planilha do contador e do extrato, e a linha não fica pendente.</span>
            </label>
          )}
          {erro && <p role="alert" className="text-red-700 font-semibold">{erro}</p>}
          <div className="flex gap-2">
            <Botao type="submit">Salvar</Botao>
            <Botao variante="secundario" onClick={() => { setForm(null); setErro(null) }}>Voltar</Botao>
          </div>
        </form>
      ) : (
        <label className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-xl bg-fundo p-3">
          <span className="font-semibold">Subir planilha (Nome, CNPJ, Categoria)</span>
          <input type="file" accept=".xlsx" className="campo" onChange={(e) => { void subirPlanilha(e.target.files?.[0]); e.target.value = '' }} />
        </label>
      )}
      {msgPlanilha && <p role="status" className="font-semibold">{msgPlanilha}</p>}
      {!form && <p className="text-sm text-suave">Na planilha, fornecedor com o mesmo nome ou CNPJ de um cadastrado só completa CNPJ e
        categoria que estejam vazios; o que já está preenchido não muda.</p>}
      {!form && erro && <p role="alert" className="text-red-700 font-semibold">{erro}</p>}
      {(dados?.fornecedores ?? []).length > 0 && (
        <div className={`${LINHA_FORN} hidden md:grid text-sm font-semibold text-suave border-b border-borda pb-1`} aria-hidden="true">
          <span>Fornecedor</span><span>Categoria padrão</span><span>NF</span><span />
        </div>
      )}
      <ul className="flex flex-col divide-y divide-borda">
        {(dados?.fornecedores ?? []).map((f: Fornecedor) => (
          <li key={f.id} className={`grid ${LINHA_FORN} py-1.5 ${f.ativo ? '' : 'text-suave'}`}>
            <span className="col-span-full md:col-span-1 min-w-0">
              <span className="font-semibold break-words">{f.nome}</span>{!f.ativo && ' · inativo'}
              <span className="block text-sm text-suave">{formatarDocumento(f.cnpj) || 'sem CNPJ'}</span>
            </span>
            <span className="text-sm">{nomeCat.get(f.categoria_id ?? '') ?? ''}</span>
            <span className="text-sm">{f.usa_recibo ? `sem NF: ${textoSemNf(f)}` : ''}</span>
            <span className="col-span-full md:col-span-1 flex gap-2 md:justify-end">
              <Botao variante="discreto" className="min-w-24" aria-label={`Editar ${f.nome}`}
                onClick={() => setForm({ id: f.id, nome: f.nome, cnpj: formatarDocumento(f.cnpj), categoria: f.categoria_id, recibo: f.usa_recibo, texto: f.sem_nf_texto ?? '' })}>Editar</Botao>
              <Botao variante="discreto" className="min-w-24" onClick={() => void rodar(() => editarFornecedor(f.id, { ativo: !f.ativo }))}>
                {f.ativo ? 'Desativar' : 'Ativar'}</Botao>
            </span>
          </li>
        ))}
      </ul>
    </section>
  )
}

// ---------------------------------------------------------------- contas fixas
const DIVISOES: { valor: DivisaoFixa; rotulo: string }[] = [
  { valor: 'todas', rotulo: 'Todas as vans igualmente' },
  { valor: 'uma', rotulo: 'Uma van' },
  { valor: 'duas', rotulo: 'Duas vans igualmente' },
]
type FormFixa = Omit<ContaFixaForm, 'valor'> & { id: string | null; valor: number | null }
const fixaVazia: FormFixa = {
  id: null, descricao: '', fornecedor_id: null, categoria_id: '', valor: null, valor_varia: false, dia_vencimento: 10,
  divisao: 'todas', van1_id: null, van2_id: null, comeca_em: null,
}

export function SecaoContasFixas() {
  const { dados, erro: erroCarga, recarregar } = useCarregar(async () => ({ ...(await carregarBase()), contas: await listarContasFixas() }))
  const { erro, setErro, rodar } = useAcao(recarregar)
  const [form, setForm] = useState<FormFixa | null>(null)
  const cats = dados?.categorias ?? []
  const nomeCat = new Map(cats.map((c) => [c.id, c.nome]))
  const opcoesVan = (dados?.vans ?? []).filter((v) => v.ativa).map((v) => ({ valor: v.id, rotulo: v.nome }))

  async function salvar(e: FormEvent) {
    e.preventDefault()
    if (!form) return
    if (!form.descricao.trim()) { setErro('Diga a descrição'); return }
    if (!form.categoria_id) { setErro('Escolha a categoria'); return }
    if (form.valor == null || form.valor <= 0) { setErro('Diga o valor previsto'); return }
    if (!Number.isInteger(form.dia_vencimento) || form.dia_vencimento < 1 || form.dia_vencimento > 31) {
      setErro('Dia do vencimento: de 1 a 31'); return
    }
    if (form.divisao !== 'todas' && !form.van1_id) { setErro('Escolha a van'); return }
    if (form.divisao === 'duas' && (!form.van2_id || form.van2_id === form.van1_id)) { setErro('Escolha duas vans diferentes'); return }
    const { id, ...resto } = form
    const f: ContaFixaForm = {
      ...resto, descricao: form.descricao.trim(), valor: form.valor,
      van1_id: form.divisao === 'todas' ? null : form.van1_id, van2_id: form.divisao === 'duas' ? form.van2_id : null,
    }
    if (await rodar(() => (id ? editarContaFixa(id, f) : criarContaFixa(f)))) setForm(null)
  }

  return (
    <section className={caixa} aria-labelledby="sec-contas-fixas">
      <h2 id="sec-contas-fixas" className="text-2xl font-bold">Contas fixas</h2>
      <p className="text-sm text-suave">
        A conta de cada mês aparece em "Contas a pagar" um mês antes (a de janeiro já aparece em dezembro), a partir do mês
        do cadastro (se o vencimento ainda não passou) ou do "Começa em". Se a conta do mês já foi lançada à mão, não
        duplica. Mudar ou desativar a conta fixa ajusta a do mês seguinte que ainda não foi paga; as do mês atual ficam.
      </p>
      {erroCarga && <p role="alert" className="text-red-700">{erroCarga}</p>}
      {form ? (
        <form onSubmit={salvar} className="flex flex-col gap-3" aria-label="Conta fixa">
          <label className="flex flex-col gap-1">
            <span className="font-semibold">Descrição</span>
            <input className="campo" value={form.descricao} maxLength={300} onChange={(e) => setForm({ ...form, descricao: e.target.value })} />
          </label>
          <ListaBusca rotulo="Fornecedor (opcional)" valor={form.fornecedor_id}
            opcoes={(dados?.fornecedores ?? []).filter((f) => f.ativo || f.id === form.fornecedor_id).map((f) => ({ valor: f.id, rotulo: f.nome }))}
            onChange={(v) => {
              const padrao = dados?.fornecedores.find((f) => f.id === v)?.categoria_id
              setForm({ ...form, fornecedor_id: v, categoria_id: padrao && cats.some((c) => c.id === padrao) ? padrao : form.categoria_id })
            }} />
          <ListaBusca rotulo="Categoria" obrigatorio valor={form.categoria_id || null}
            opcoes={cats.filter((c) => c.ativa || c.id === form.categoria_id).map((c) => ({ valor: c.id, rotulo: c.nome }))}
            onChange={(v) => setForm({ ...form, categoria_id: v ?? '' })} />
          <CampoDinheiro rotulo="Valor previsto" valor={form.valor} onChange={(v) => setForm({ ...form, valor: v })} />
          <label className="flex items-center gap-2 min-h-11">
            <input type="checkbox" checked={form.valor_varia} onChange={(e) => setForm({ ...form, valor_varia: e.target.checked })} />
            Valor varia (corrijo ao pagar)
          </label>
          <label className="flex flex-col gap-1 max-w-40">
            <span className="font-semibold">Dia do vencimento</span>
            <input type="number" className="campo" min={1} max={31} value={form.dia_vencimento}
              onChange={(e) => setForm({ ...form, dia_vencimento: parseInt(e.target.value, 10) || 0 })} />
          </label>
          <ListaBusca rotulo="Começa em (opcional)" valor={form.comeca_em}
            opcoes={opcoesComecaEm(hojeSP(), form.comeca_em)}
            onChange={(v) => setForm({ ...form, comeca_em: v })} />
          <ListaBusca rotulo="Divisão" obrigatorio valor={form.divisao} opcoes={DIVISOES}
            onChange={(v) => setForm({ ...form, divisao: (v as DivisaoFixa | null) ?? 'todas' })} />
          {form.divisao !== 'todas' && (
            <ListaBusca rotulo={form.divisao === 'uma' ? 'Van' : 'Primeira van'} obrigatorio valor={form.van1_id} opcoes={opcoesVan}
              onChange={(v) => setForm({ ...form, van1_id: v })} />
          )}
          {form.divisao === 'duas' && (
            <ListaBusca rotulo="Segunda van" obrigatorio valor={form.van2_id} opcoes={opcoesVan}
              onChange={(v) => setForm({ ...form, van2_id: v })} />
          )}
          {erro && <p role="alert" className="text-red-700 font-semibold">{erro}</p>}
          <div className="flex gap-2">
            <Botao type="submit">Salvar</Botao>
            <Botao variante="secundario" onClick={() => { setForm(null); setErro(null) }}>Voltar</Botao>
          </div>
        </form>
      ) : (
        <div><Botao onClick={() => setForm(fixaVazia)}>+ Conta fixa</Botao></div>
      )}
      {!form && erro && <p role="alert" className="text-red-700 font-semibold">{erro}</p>}
      <ul className="flex flex-col divide-y">
        {(dados?.contas ?? []).map((c: ContaFixa) => (
          <li key={c.id} className={`flex flex-wrap items-center gap-2 py-2 ${c.ativa ? '' : 'text-suave'}`}>
            <span className="font-semibold">{c.descricao}</span>
            <span className="text-sm">dia {c.dia_vencimento} · {formatarReais(c.valor)}{c.valor_varia ? ' (varia)' : ''}</span>
            {c.comeca_em && <span className="text-sm">começa em {rotuloMesAno(c.comeca_em)}</span>}
            <span className="text-sm">{nomeCat.get(c.categoria_id) ?? ''}</span>
            {!c.ativa && <span className="text-sm">(inativa)</span>}
            <span className="ml-auto flex gap-2">
              <Botao variante="discreto" className="min-w-24" aria-label={`Editar ${c.descricao}`}
                onClick={() => { const { ativa: _a, ...r } = c; void _a; setForm(r) }}>Editar</Botao>
              <Botao variante="discreto" className="min-w-24" onClick={() => void rodar(() => editarContaFixa(c.id, { ativa: !c.ativa }))}>
                {c.ativa ? 'Desativar' : 'Ativar'}</Botao>
            </span>
          </li>
        ))}
      </ul>
    </section>
  )
}
