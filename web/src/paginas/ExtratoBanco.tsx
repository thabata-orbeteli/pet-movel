// Extrato do banco (U28): o Carlos sobe o .xlsx da Caixa; cada linha cai no mês da Data Movimento, é ligada ao que
// já está lançado (despesa paga, semana do prestador, vale, fatura do cartão) e ganha a NF. Conferência banco x
// sistema, NF pendente de qualquer mês e a planilha do ano para o contador (uma aba por mês).
import { useState } from 'react'
import { Link } from 'react-router'
import Botao from '../componentes/Botao'
import { useCarregar } from '../componentes/Carregavel'
import ContasBancarias from '../componentes/ContasBancarias'
import ListaBusca from '../componentes/ListaBusca'
import { listarClientesAtivos } from '../dados/planejamento'
import { carregarNotasFiscais } from '../dados/relatorios'
import {
  apagarExtratoMes, baixaClienteExtrato, classificarExtrato, desfazerBaixaExtrato, extratoClientesMes, destinosSaque, emAbertoComPix, extratoMes, extratoMeses, importarExtrato, ligarBaixaExtrato, ligarExtrato, listarContasBancarias, nfExtrato, oQueFoiExtrato,
  type AbertoComPix, type CandidatoCliente, type ClientesLinha, type ExtratoMes, type ItemSistema,
} from '../dados/extratoBanco'
import {
  abaExtrato, diferenca, ROTULO_DESTINO, textoDestinos, textoParaOnde, lerExtratoAbas, rotuloTipo, TIPOS_ENTRADA, TIPOS_SAIDA, type DestinoSaque, type LinhaExtrato, type TipoDestino, type TipoLinha, type Vinculo,
} from '../lib/extratoBanco'
import { lerAbas } from '../lib/faturaCartao'
import { inicioMes, rotuloMes, somarMeses } from '../lib/fechamento'
import { listarVansAtivas } from '../dados/semana'
import { formatarReais, lerReais, normalizar } from '../lib/formatos'
import { baixarPlanilha } from '../lib/planilha'
import { hojeSP } from '../lib/van'

const ddmm = (d: string) => `${d.slice(8, 10)}/${d.slice(5, 7)}`
const chaveItem = (i: Pick<Vinculo, 'tipo' | 'id'>) => `${i.tipo}:${i.id}`
const SAIDAS_DO_SISTEMA: TipoLinha[] = ['fornecedor', 'prestador', 'cartao', 'outra_saida']

type Filtro = 'todas' | 'pendentes' | 'conferencia' | 'sem_cliente'

export default function ExtratoBanco() {
  // abre no mês passado: o extrato é exportado no começo do mês seguinte
  const [mes, setMes] = useState(somarMeses(inicioMes(hojeSP()), -1).slice(0, 7))
  const mesIso = `${mes}-01`
  const ano = Number(mes.slice(0, 4))
  // conta bancária (U32): vem escolhida a primeira ativa; a escolha só aparece com mais de uma
  const contasC = useCarregar(listarContasBancarias)
  const contas = contasC.dados ?? []
  const [contaEsc, setContaEsc] = useState<string | null>(null)
  const conta = contaEsc ?? contas.find((c) => c.ativa)?.id ?? null
  const nomeConta = contas.find((c) => c.id === conta)?.nome ?? ''
  const { dados, erro, recarregar } = useCarregar(
    () => (conta
      ? extratoClientesMes(mesIso, conta)
        .then((clientes) => Promise.all([extratoMes(mesIso, conta), extratoMeses(ano, conta), emAbertoComPix(conta)])
          .then(([m, meses, abertos]) => ({ m, meses, clientes, abertos })))
      : new Promise<never>(() => {})), `${mesIso}|${conta}`)
  const [filtro, setFiltro] = useState<Filtro>('todas')
  const [aviso, setAviso] = useState<string | null>(null)
  const [resultado, setResultado] = useState<string | null>(null)
  const [enviando, setEnviando] = useState(false)
  const [ligando, setLigando] = useState<string | null>(null)
  const [apagar, setApagar] = useState(false)

  async function subir(arquivo: File | undefined) {
    setAviso(null); setResultado(null)
    if (!arquivo) return
    setEnviando(true)
    try {
      const r = lerExtratoAbas(lerAbas(new Uint8Array(await arquivo.arrayBuffer())))
      if (!r.linhas.length) throw new Error(r.ignoradas[0]?.motivo ?? 'O arquivo não tem nenhum movimento')
      const res = await importarExtrato(r.linhas, conta)
      const meses = res.meses.map((m) => rotuloMes(m)).join(', ')
      setResultado(`${res.novas} linhas novas (${meses || 'nenhum mês'}), ${res.repetidas} já estavam no sistema, ` +
        `${res.ligadas} ligadas sozinhas ao que já estava lançado.` +
        (r.ignoradas.length ? ` Abas fora: ${r.ignoradas.map((i) => `${i.aba} (${i.motivo})`).join('; ')}.` : ''))
      const ultimo = [...res.meses].sort().at(-1)
      if (ultimo && !res.meses.includes(mesIso)) setMes(ultimo.slice(0, 7))
      recarregar()
    } catch (e) {
      setAviso((e as Error).message)
    } finally {
      setEnviando(false)
    }
  }

  async function baixarAno() {
    setAviso(null)
    try {
      const meses = await extratoMeses(ano, conta)
      if (!meses.length) { setAviso(`Nenhum extrato de ${ano} no sistema`); return }
      const abas = []
      for (const m of meses) abas.push(abaExtrato(m.mes, (await extratoMes(m.mes, conta)).linhas))
      baixarPlanilha(contas.length > 1 ? `Extratos ${ano} ${nomeConta}.xlsx` : `Extratos ${ano}.xlsx`, abas)
    } catch (e) {
      setAviso((e as Error).message)
    }
  }

  async function confirmarApagar() {
    try {
      await apagarExtratoMes(mesIso, conta)
      setApagar(false); recarregar()
    } catch (e) {
      setAviso((e as Error).message)
    }
  }

  const d = dados?.m
  const linhas = d?.linhas ?? []
  const semBanco = linhas.filter((l) => l.valor < 0 && SAIDAS_DO_SISTEMA.includes(l.tipo) && !l.vinculos.length)
  const semSistema = (d?.sem_ligacao ?? []).filter((i) => i.no_mes)
  const diferentes = linhas.filter((l) => diferenca(l) !== 0)
  // entradas de cliente ainda sem dono (U67): sem baixa ativa ligada
  const semCliente = linhas.filter((l) => l.tipo === 'cliente' && !dados?.clientes.get(l.id)?.baixas.some((b) => !b.estornado))
  const visiveis = filtro === 'pendentes' ? linhas.filter((l) => l.pendente)
    : filtro === 'conferencia' ? [...semBanco, ...diferentes.filter((l) => !semBanco.includes(l))]
    : filtro === 'sem_cliente' ? semCliente : linhas
  const outrosPendentes = (dados?.meses ?? []).filter((m) => m.mes !== mesIso && m.pendentes > 0)

  return (
    <main className="p-4 flex flex-col gap-4">
      <h1 className="font-titulo font-bold text-3xl uppercase">Extrato do banco</h1>
      <p className="text-sm text-suave">Envie o extrato da Caixa (.xlsx). Cada linha fica no mês da Data Movimento (o Pix do dia
        31 que a Caixa lança no mês seguinte volta para o mês certo quando você envia o próximo extrato) e a mesma linha não entra
        duas vezes. O que já foi lançado em <Link className="underline" to="/admin/despesas?aba=a-pagar">Despesas › A pagar</Link>,
        no pagamento dos prestadores e na fatura do cartão é ligado sozinho e traz a NF.</p>
      {aviso && <p role="alert" className="text-red-700 font-semibold">{aviso}</p>}

      {contasC.erro && <p role="alert" className="text-red-700 font-semibold">{contasC.erro}</p>}
      {contasC.dados && !conta && <p role="alert" className="p-3 bg-aviso rounded">Cadastre a conta bancária da empresa (abaixo) para enviar o extrato.</p>}

      <section aria-label="Mês e arquivo" className="flex flex-wrap items-end gap-3">
        {contas.length > 1 && (
          <label className="flex flex-col gap-1">
            <span className="font-semibold">Conta</span>
            <select className="campo" value={conta ?? ''} onChange={(e) => setContaEsc(e.target.value)}>
              {contas.map((c) => <option key={c.id} value={c.id}>{c.nome}{c.ativa ? '' : ' (desativada)'}</option>)}
            </select>
          </label>
        )}
        <label className="flex flex-col gap-1">
          <span className="font-semibold">Mês</span>
          <input type="month" className="campo" value={mes} onChange={(e) => e.target.value && setMes(e.target.value)} />
        </label>
        <label className="flex flex-col gap-1">
          <span className="font-semibold">Enviar extrato (.xlsx)</span>
          <input type="file" accept=".xlsx" className="campo" disabled={enviando || !conta}
            onChange={(e) => { void subir(e.target.files?.[0]); e.target.value = '' }} />
        </label>
        <Botao variante="secundario" onClick={() => void baixarAno()}>Baixar Extratos {ano}.xlsx (contador)</Botao>
      </section>
      {enviando && <p>Lendo o extrato…</p>}
      {resultado && <p role="status" className="p-3 bg-green-50 rounded">{resultado}</p>}
      {outrosPendentes.length > 0 && (
        <p className="p-3 bg-aviso rounded">NF pendente em outros meses:{' '}
          {outrosPendentes.map((m, i) => (
            <span key={m.mes}>{i > 0 && ', '}
              <button type="button" className="underline font-semibold" onClick={() => { setMes(m.mes.slice(0, 7)); setFiltro('pendentes') }}>
                {rotuloMes(m.mes)} ({m.pendentes})</button></span>))}
        </p>
      )}

      {!dados && conta && (erro ? <p role="alert" className="text-red-700 font-semibold">{erro}</p> : <p>Carregando…</p>)}
      {dados?.abertos && <EmAbertoComPix a={dados.abertos} aoMudar={recarregar} aoErro={setAviso} />}
      {d && !linhas.length && <p>Nenhum extrato de {rotuloMes(mesIso)} no sistema.</p>}
      {d && linhas.length > 0 && (
        <>
          <Resumo d={d} />
          <section aria-label="Conferência" className="flex flex-col gap-1">
            <h2 className="font-titulo font-bold text-xl uppercase">Conferência banco x sistema</h2>
            <p>No banco e não no sistema: <b>{semBanco.length}</b> saídas ({formatarReais(-semBanco.reduce((s, l) => s + l.valor, 0))})
              · Valor diferente do lançado: <b>{diferentes.length}</b>
              · No sistema e não no banco: <b>{semSistema.length}</b> ({formatarReais(semSistema.reduce((s, i) => s + i.valor, 0))})</p>
            {semSistema.length > 0 && (
              <details>
                <summary className="cursor-pointer underline">Ver o que está no sistema e não apareceu no banco</summary>
                <ul className="pl-4 list-disc">
                  {semSistema.map((i) => <li key={chaveItem(i)}>{ddmm(i.data)} · {i.pessoa ?? ''} · {i.descricao} · {formatarReais(i.valor)}</li>)}
                </ul>
              </details>
            )}
          </section>

          <div role="tablist" className="flex gap-2">
            {([['todas', `Todas (${linhas.length})`], ['pendentes', `NF pendente (${d.resumo.pendentes})`],
              ['conferencia', `A conferir (${semBanco.length + diferentes.filter((l) => !semBanco.includes(l)).length})`],
              ['sem_cliente', `Entradas sem cliente (${semCliente.length})`]] as const)
              .map(([f, r]) => (
                <Botao key={f} role="tab" aria-selected={filtro === f} variante={filtro === f ? 'principal' : 'secundario'}
                  onClick={() => setFiltro(f)}>{r}</Botao>
              ))}
          </div>

          {filtro === 'sem_cliente' && (
            <p className="text-sm text-suave">Pix e depósitos de clientes que ainda não foram atribuídos a ninguém. As sugestões
              são só de clientes que ainda têm valor em aberto; quem já pagou não aparece. Nada recebe baixa sem você confirmar.
              Valor menor que o em aberto vira pagamento parcial; maior vira crédito do cliente.</p>
          )}
          {filtro === 'sem_cliente' && !semCliente.length && <p>Todas as entradas de clientes do mês já têm dono.</p>}
          <ul className="flex flex-col divide-y">
            {visiveis.map((l) => (
              <LinhaBanco key={`${l.id}|${l.nf ?? ''}|${l.justificativa ?? ''}|${l.tipo}`} l={l} aberta={ligando === l.id} itens={d.sem_ligacao}
                clientes={dados?.clientes.get(l.id)}
                aoAbrir={() => setLigando(ligando === l.id ? null : l.id)}
                aoMudar={() => { setLigando(null); recarregar() }} aoErro={setAviso} />
            ))}
          </ul>

          <section aria-label="Apagar extrato do mês" className="flex flex-wrap items-center gap-2 pt-4">
            {!apagar && <Botao variante="secundario" onClick={() => setApagar(true)}>Apagar o extrato de {rotuloMes(mesIso)}{contas.length > 1 ? ` (${nomeConta})` : ''}</Botao>}
            {apagar && (<>
              <span className="font-semibold">Apagar as {linhas.length} linhas e as ligações delas? (quem é quem continua salvo)</span>
              <Botao onClick={() => void confirmarApagar()}>Apagar</Botao>
              <Botao variante="secundario" onClick={() => setApagar(false)}>Cancelar</Botao>
            </>)}
          </section>
        </>
      )}

      {contasC.dados && <ContasBancarias contas={contas} aoSalvar={contasC.recarregar} />}
    </main>
  )
}

function Resumo({ d }: { d: ExtratoMes }) {
  const r = d.resumo
  // U35: a NF de serviços é o total das notas do mês (competência), não mais o que entrou no banco + dinheiro das vans
  const notas = useCarregar(() => carregarNotasFiscais(d.mes), d.mes)
  const nf = notas.dados?.mes === d.mes ? notas.dados.total : null
  const caixa = [
    ['Entradas', r.entradas], ['Saídas', r.saidas], ['Pix e depósitos de clientes', r.clientes],
    ['Dinheiro recebido nas vans', r.dinheiro_vans],
  ] as const
  return (
    <section aria-label="Resumo do mês" className="flex flex-col gap-2">
      <div className="grid gap-2 sm:grid-cols-4">
        {caixa.map(([t, v]) => (
          <div key={t} className="p-3 rounded bg-gray-100"><div className="text-sm">{t}</div><div className="font-bold">{formatarReais(v)}</div></div>
        ))}
      </div>
      <p className="p-3 rounded bg-aviso">
        <b>Valor da NF de serviços: {nf === null ? (notas.erro ? '—' : 'calculando…') : formatarReais(nf)}</b> (serviços
        finalizados no mês, pagos ou não; uma nota por cliente marcado e a nota sem tomador em{' '}
        <Link className="underline" to={`/admin/relatorios?mes=${d.mes.slice(0, 7)}`}>Relatórios → Notas fiscais do mês</Link>).
      </p>
    </section>
  )
}

type PropsLinha = {
  l: LinhaExtrato; aberta: boolean; itens: ItemSistema[]; clientes?: ClientesLinha
  aoAbrir: () => void; aoMudar: () => void; aoErro: (m: string) => void
}

function LinhaBanco({ l, aberta, itens, clientes, aoAbrir, aoMudar, aoErro }: PropsLinha) {
  const [nf, setNf] = useState(l.nf ?? '')
  const [just, setJust] = useState(l.justificativa ?? '')
  const [mesma, setMesma] = useState(l.tipo === 'prestador')
  const [oQue, setOQue] = useState(l.o_que_foi ?? '')
  const [editarDestinos, setEditarDestinos] = useState(false)
  const saida = l.valor < 0
  const paraOnde = textoParaOnde(l.para_onde, formatarReais)
  const dif = diferenca(l)
  const mudouNf = nf !== (l.nf ?? '') || just !== (l.justificativa ?? '')

  async function tipo(t: TipoLinha) {
    try { await classificarExtrato(l.id, t); aoMudar() } catch (e) { aoErro((e as Error).message) }
  }
  async function salvarOQue() {
    if (oQue.trim() === (l.o_que_foi ?? '')) return
    try { await oQueFoiExtrato(l.id, oQue); aoMudar() } catch (e) { aoErro((e as Error).message) }
  }
  async function salvarNf() {
    try { await nfExtrato(l.id, nf, just, mesma); aoMudar() } catch (e) { aoErro((e as Error).message) }
  }

  return (
    <li className="py-3 flex flex-col gap-2" aria-label={`${ddmm(l.data_movimento)} ${l.nome ?? l.historico}`}>
      <div className={`flex flex-wrap gap-3 ${saida ? '' : 'text-green-700'}`}>
        <span className="w-14 font-semibold">{ddmm(l.data_movimento)}</span>
        <span className="font-semibold">{l.nome ?? '—'}</span>
        <span className="text-sm text-suave">{l.historico}{l.cpf_cnpj ? ` · ${l.cpf_cnpj}` : ''}</span>
        {l.pendente && <span className="text-sm bg-aviso px-2 rounded">sem NF</span>}
        <span className="ml-auto font-semibold">{formatarReais(l.valor)}</span>
      </div>
      <div className="flex flex-wrap items-end gap-3">
        <label className="flex flex-col gap-1">
          <span className="text-sm font-semibold">Tipo</span>
          <select className="campo" value={l.tipo} onChange={(e) => void tipo(e.target.value as TipoLinha)}>
            {(saida ? TIPOS_SAIDA : TIPOS_ENTRADA).map((t) => <option key={t.valor} value={t.valor}>{t.rotulo}</option>)}
          </select>
        </label>
        {saida && (<>
          <label className="flex flex-col gap-1">
            <span className="text-sm font-semibold">NF</span>
            <input className="campo w-36" maxLength={200} title="Mais de uma NF: separe por vírgula" value={nf} placeholder={l.nf_efetiva ?? ''} onChange={(e) => setNf(e.target.value)} />
          </label>
          <label className="flex flex-col gap-1 grow">
            <span className="text-sm font-semibold">Sem NF: justificativa</span>
            <input className="campo" maxLength={300} value={just} onChange={(e) => setJust(e.target.value)} />
          </label>
          {l.tipo === 'prestador' && (
            <label className="flex items-center gap-2 min-h-11">
              <input type="checkbox" checked={mesma} onChange={(e) => setMesma(e.target.checked)} />
              <span className="text-sm">mesma NF nos outros Pix dele no mês</span>
            </label>
          )}
          {mudouNf && <Botao onClick={() => void salvarNf()}>Salvar NF</Botao>}
          <Botao variante="secundario" onClick={aoAbrir}>{aberta ? 'Fechar' : l.vinculos.length ? 'Mudar ligação' : 'Ligar a um lançamento'}</Botao>
        </>)}
        {l.rotulo && !l.nf_efetiva && !l.justificativa && <span className="text-sm">Vai para o contador como “{l.rotulo}”</span>}
      </div>
      {saida && (
        <div className="flex flex-wrap items-end gap-3">
          <label className="flex flex-col gap-1 grow">
            <span className="text-sm font-semibold">O que foi <span className="font-normal">(opcional, não vai para o contador)</span></span>
            <input className="campo" maxLength={120} value={oQue} placeholder="Ex.: óleo do gerador"
              onChange={(e) => setOQue(e.target.value)} onBlur={() => void salvarOQue()} />
          </label>
        </div>
      )}
      {paraOnde && <p className="text-sm">Para onde foi: {paraOnde}</p>}
      {l.tipo === 'cliente' && clientes && <BaixaCliente l={l} c={clientes} aoMudar={aoMudar} aoErro={aoErro} />}
      {l.saque && (
        <div className="flex flex-wrap items-center gap-3">
          <p className="text-sm">
            Destino do saque: {l.destinos?.length ? textoDestinos(l.destinos, formatarReais) : l.vinculos.length ? 'pagamento ligado' : <b className="text-red-700">diga para onde foi o dinheiro</b>}
            {dif !== 0 && !l.vinculos.length && <b className="text-red-700"> · diferença de {formatarReais(dif)} para o banco</b>}
          </p>
          <Botao variante="secundario" onClick={() => setEditarDestinos(!editarDestinos)}>{editarDestinos ? 'Fechar destinos' : 'Destinos do saque'}</Botao>
        </div>
      )}
      {l.saque && editarDestinos && (
        <DestinosSaque l={l} aoSalvar={() => { setEditarDestinos(false); aoMudar() }} aoErro={aoErro} />
      )}
      {l.vinculos.length > 0 && (
        <p className="text-sm">
          Ligado a: {l.vinculos.map((v) => `${v.pessoa ? v.pessoa + ' · ' : ''}${v.descricao ?? ''} (${formatarReais(v.valor)}${v.nf ? `, NF ${v.nf}` : ''})`).join(' + ')}
          {dif !== 0 && <b className="text-red-700"> · diferença de {formatarReais(dif)} para o banco</b>}
          {l.nf_efetiva && !l.nf && <> · NF: <b>{l.nf_efetiva}</b></>}
        </p>
      )}
      {saida && !l.vinculos.length && SAIDAS_DO_SISTEMA.includes(l.tipo) && (
        <p className="text-sm text-red-700">Não achei esse pagamento no sistema: ligue a um lançamento ou lance a despesa.</p>
      )}
      {aberta && <Ligar l={l} itens={itens} aoSalvar={aoMudar} aoErro={aoErro} />}
    </li>
  )
}

/** Escolher o que no sistema forma este pagamento (pode ser mais de um: semana + despesa da pilha). */
function Ligar({ l, itens, aoSalvar, aoErro }: { l: LinhaExtrato; itens: ItemSistema[]; aoSalvar: () => void; aoErro: (m: string) => void }) {
  const [busca, setBusca] = useState('')
  const [marcados, setMarcados] = useState<Set<string>>(new Set(l.vinculos.map(chaveItem)))
  const todos: Vinculo[] = [...l.vinculos, ...itens]
  const b = normalizar(busca)
  const lista = todos.filter((i) => marcados.has(chaveItem(i)) || !b ||
    normalizar(`${i.pessoa ?? ''} ${i.descricao ?? ''} ${formatarReais(i.valor)}`).includes(b))
    // o de mesmo valor e data mais perto primeiro
    .sort((x, y) => Number(y.valor === -l.valor) - Number(x.valor === -l.valor)
      || Math.abs(Date.parse(x.data) - Date.parse(l.data_movimento)) - Math.abs(Date.parse(y.data) - Date.parse(l.data_movimento)))
    .slice(0, 40)
  const soma = todos.filter((i) => marcados.has(chaveItem(i))).reduce((s, i) => s + i.valor, 0)
  const falta = Math.round((-l.valor - soma) * 100) / 100

  function alternar(k: string) {
    const n = new Set(marcados)
    if (n.has(k)) n.delete(k); else n.add(k)
    setMarcados(n)
  }
  async function salvar() {
    try {
      await ligarExtrato(l.id, todos.filter((i) => marcados.has(chaveItem(i))).map((i) => ({ tipo: i.tipo, id: i.id })))
      aoSalvar()
    } catch (e) {
      aoErro((e as Error).message)
    }
  }

  return (
    <div className="p-3 rounded border flex flex-col gap-2">
      <label className="flex flex-col gap-1">
        <span className="text-sm font-semibold">Buscar no que foi lançado (despesas, semanas, vales, faturas do cartão)</span>
        <input className="campo" value={busca} onChange={(e) => setBusca(e.target.value)} />
      </label>
      <ul className="flex flex-col">
        {lista.map((i) => (
          <li key={chaveItem(i)}>
            <label className="flex items-center gap-2 min-h-11">
              <input type="checkbox" checked={marcados.has(chaveItem(i))} onChange={() => alternar(chaveItem(i))} />
              <span>{ddmm(i.data)} · {i.pessoa ? `${i.pessoa} · ` : ''}{i.descricao} · <b>{formatarReais(i.valor)}</b>
                {'pago' in i && !(i as ItemSistema).pago ? ' (ainda não pago)' : ''}</span>
            </label>
          </li>
        ))}
        {!lista.length && <li className="text-sm">Nada lançado perto deste mês com essa busca.</li>}
      </ul>
      <p className="font-semibold">Banco {formatarReais(-l.valor)} · marcado {formatarReais(soma)}
        {falta !== 0 && <span className="text-red-700"> · diferença {formatarReais(falta)}</span>}</p>
      <div className="flex gap-2">
        <Botao onClick={() => void salvar()}>Salvar ligação</Botao>
        <span className="text-sm self-center">{rotuloTipo(l.tipo)}</span>
      </div>
    </div>
  )
}

type DestinoEditado = { tipo: TipoDestino; valor: string; van_id: string; texto: string }

/** Destinos do saque (U37): caixa de uma van, compra ou outro, com o valor de cada; o pagamento de fornecedor ou
 *  prestador é a ligação de sempre. A soma (ligações + destinos) deve dar o valor do saque. */
function DestinosSaque({ l, aoSalvar, aoErro }: { l: LinhaExtrato; aoSalvar: () => void; aoErro: (m: string) => void }) {
  const vans = useCarregar(listarVansAtivas).dados ?? []
  const [lista, setLista] = useState<DestinoEditado[]>(() => (l.destinos?.length ? l.destinos : [{ tipo: 'caixa_van', valor: 0 } as DestinoSaque])
    .map((d) => ({ tipo: d.tipo, valor: d.valor ? String(d.valor).replace('.', ',') : '', van_id: d.van_id ?? '', texto: d.texto ?? '' })))
  const ligado = l.vinculos.reduce((s, v) => s + v.valor, 0)
  const soma = lista.reduce((s, d) => { const v = lerReais(d.valor) ?? 0; return s + (Number.isFinite(v) ? v : 0) }, 0)
  const falta = Math.round((-l.valor - ligado - soma) * 100) / 100

  function mudar(i: number, p: Partial<DestinoEditado>) {
    setLista(lista.map((d, j) => (j === i ? { ...d, ...p } : d)))
  }
  async function salvar() {
    const destinos: DestinoSaque[] = []
    for (const d of lista) {
      const valor = lerReais(d.valor)
      if (!valor && !d.texto.trim() && !d.van_id) continue
      if (!valor || !Number.isFinite(valor) || valor <= 0) { aoErro('Digite o valor de cada destino.'); return }
      if (d.tipo === 'caixa_van' && !d.van_id) { aoErro('Escolha a van.'); return }
      if (d.tipo === 'outro' && !d.texto.trim()) { aoErro('Diga o que foi o destino.'); return }
      destinos.push({ tipo: d.tipo, valor, van_id: d.tipo === 'caixa_van' ? d.van_id : null, texto: d.texto.trim() || null })
    }
    try { await destinosSaque(l.id, destinos); aoSalvar() } catch (e) { aoErro((e as Error).message) }
  }

  return (
    <div className="p-3 rounded border flex flex-col gap-2">
      <p className="text-sm">Pagamento de fornecedor ou prestador: use “Ligar a um lançamento”.</p>
      {lista.map((d, i) => (
        <div key={i} className="flex flex-wrap items-end gap-3">
          <label className="flex flex-col gap-1">
            <span className="text-sm font-semibold">Destino</span>
            <select className="campo" value={d.tipo} onChange={(e) => mudar(i, { tipo: e.target.value as TipoDestino })}>
              {(Object.keys(ROTULO_DESTINO) as TipoDestino[]).map((t) => <option key={t} value={t}>{ROTULO_DESTINO[t]}</option>)}
            </select>
          </label>
          {d.tipo === 'caixa_van' && (
            <label className="flex flex-col gap-1">
              <span className="text-sm font-semibold">Van</span>
              <select className="campo" value={d.van_id} onChange={(e) => mudar(i, { van_id: e.target.value })}>
                <option value="">Escolha</option>
                {vans.map((v) => <option key={v.id} value={v.id}>{v.nome}</option>)}
              </select>
            </label>
          )}
          {d.tipo !== 'caixa_van' && (
            <label className="flex flex-col gap-1 grow">
              <span className="text-sm font-semibold">{d.tipo === 'outro' ? 'O que foi' : 'O que foi (opcional)'}</span>
              <input className="campo" maxLength={120} value={d.texto} onChange={(e) => mudar(i, { texto: e.target.value })} />
            </label>
          )}
          <label className="flex flex-col gap-1">
            <span className="text-sm font-semibold">Valor</span>
            <input className="campo w-32" inputMode="decimal" aria-label={`Valor do destino ${i + 1}`} value={d.valor}
              onChange={(e) => mudar(i, { valor: e.target.value })} />
          </label>
          <Botao variante="secundario" onClick={() => setLista(lista.filter((_, j) => j !== i))}>Tirar</Botao>
        </div>
      ))}
      <p className="font-semibold">Saque {formatarReais(-l.valor)}{ligado ? ` · pagamentos ligados ${formatarReais(ligado)}` : ''} · destinos {formatarReais(soma)}
        {falta !== 0 && <span className="text-red-700"> · diferença {formatarReais(falta)}</span>}</p>
      <div className="flex flex-wrap gap-2">
        <Botao variante="secundario" onClick={() => setLista([...lista, { tipo: 'caixa_van', valor: '', van_id: '', texto: '' }])}>+ Destino</Botao>
        <Botao onClick={() => void salvar()}>Salvar destinos</Botao>
      </div>
    </div>
  )
}

/** Baixa do cliente pelo extrato (U38): de qual cliente é a entrada (vem sugerido pelo nome do Pix ou pela regra);
 *  depósito em dinheiro pode ser de vários clientes. Vira pagamento da fatura dele na data do movimento. */
function BaixaCliente({ l, c, aoMudar, aoErro }: { l: LinhaExtrato; c: ClientesLinha; aoMudar: () => void; aoErro: (m: string) => void }) {
  const [aberta, setAberta] = useState(false)
  const feitas = c.baixas.filter((b) => !b.estornado)
  const sug = c.sugestoes
  async function desfazer() {
    try { await desfazerBaixaExtrato(l.id); aoMudar() } catch (e) { aoErro((e as Error).message) }
  }
  async function ligar(pagamento: string) {
    try { await ligarBaixaExtrato(l.id, pagamento); aoMudar() } catch (e) { aoErro((e as Error).message) }
  }
  async function darBaixa(cliente: string) {
    try { await baixaClienteExtrato(l.id, [{ cliente_id: cliente, valor: l.valor }]); aoMudar() } catch (e) { aoErro((e as Error).message) }
  }
  if (feitas.length) {
    return (
      <div className="flex flex-wrap items-center gap-3">
        <p className="text-sm">Baixa na fatura: {feitas.map((b) => `${b.cliente} ${formatarReais(b.valor)}${b.ja_existia ? ' (baixa do comprovante)' : ''}`).join(' + ')}</p>
        <Botao variante="secundario" onClick={() => void desfazer()}>Desfazer baixa</Botao>
      </div>
    )
  }
  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center gap-3">
        <p className="text-sm text-red-700">De qual cliente é? Ainda sem baixa na fatura.</p>
        <Botao variante="secundario" onClick={() => setAberta(!aberta)}>{aberta ? 'Fechar' : sug?.candidatos.length || sug?.ja_baixado.length ? 'Outro cliente' : 'Dar baixa na fatura'}</Botao>
      </div>
      {sug?.ja_baixado.map((b) => (
        <div key={b.pagamento_id} className="flex flex-wrap items-center gap-3 p-2 rounded bg-gray-100">
          <p className="text-sm">Já tem baixa pelo comprovante: <b>{b.cliente}</b>, {formatarReais(l.valor)} em {ddmm(b.data)}. É este Pix?</p>
          <Botao variante="secundario" onClick={() => void ligar(b.pagamento_id)}>É esta baixa</Botao>
        </div>
      ))}
      {sug?.candidatos.map((k) => (
        <div key={k.cliente_id} className="flex flex-wrap items-center gap-3 p-2 rounded bg-gray-100">
          <span className={`text-sm font-semibold px-2 rounded ${k.nivel === 'provavel' ? 'bg-green-100' : 'bg-aviso'}`}>
            {k.nivel === 'provavel' ? 'Provável' : 'Talvez'}</span>
          <p className="text-sm grow"><b>{k.cliente}</b> · em aberto {formatarReais(k.em_aberto)} · {k.motivo}{textoSobra(l.valor, k)}</p>
          <Botao variante="secundario" onClick={() => void darBaixa(k.cliente_id)}>Dar baixa</Botao>
        </div>
      ))}
      {aberta && <EditarBaixa l={l} sugerido={c.sugerido} aoSalvar={() => { setAberta(false); aoMudar() }} aoErro={aoErro} />}
    </div>
  )
}

/** Clientes em aberto × extrato (U67): o ponto de partida é quem ainda não tem baixa. Para cada um, os Pix sem dono
 *  no extrato que podem ser dele; o Carlos dá baixa com o Pix (parcial vale; a mais vira crédito) ou ignora. */
function EmAbertoComPix({ a, aoMudar, aoErro }: { a: { clientes: AbertoComPix[]; sem_pix: number }; aoMudar: () => void; aoErro: (m: string) => void }) {
  const [ignorados, setIgnorados] = useState<Set<string>>(new Set())
  const [salvando, setSalvando] = useState(false)
  const lista = a.clientes
    .map((c) => ({ ...c, pix: c.pix.filter((p) => !ignorados.has(`${c.cliente_id}|${p.linha_id}`)) }))
    .filter((c) => c.pix.length)
  async function darBaixa(c: AbertoComPix, p: AbertoComPix['pix'][number]) {
    setSalvando(true)
    try { await baixaClienteExtrato(p.linha_id, [{ cliente_id: c.cliente_id, valor: p.valor }]); aoMudar() }
    catch (e) { aoErro((e as Error).message) }
    finally { setSalvando(false) }
  }
  return (
    <section aria-label="Clientes em aberto que podem ter pago" className="flex flex-col gap-2 p-3 rounded border-2 border-amarelo">
      <h2 className="font-titulo font-bold text-xl uppercase">Clientes em aberto que podem ter pago ({lista.length})</h2>
      <p className="text-sm text-suave">Só clientes sem baixa (com valor em aberto), olhando todos os extratos já subidos. Para cada
        um, os Pix sem dono que podem ser dele. Confira antes de recobrar: dê baixa com o Pix ou, se não for, “Não é”.
        {a.sem_pix > 0 && ` Outros ${a.sem_pix} clientes em aberto não têm nenhum Pix parecido no extrato.`}</p>
      {!lista.length && <p>Nenhum Pix no extrato parece ser de cliente em aberto.</p>}
      <ul className="flex flex-col divide-y">
        {lista.map((c) => (
          <li key={c.cliente_id} className="py-2 flex flex-col gap-1" aria-label={c.cliente}>
            <p><b>{c.cliente}</b> · em aberto {formatarReais(c.em_aberto)}</p>
            {c.pix.map((p) => (
              <div key={p.linha_id} className="flex flex-wrap items-center gap-3 pl-3">
                <span className={`text-sm font-semibold px-2 rounded ${p.nivel === 'provavel' ? 'bg-green-100' : 'bg-aviso'}`}>
                  {p.nivel === 'provavel' ? 'Provável' : 'Talvez'}</span>
                <p className="text-sm grow">Pode ter pago: Pix de <b>{p.nome ?? '—'}</b>, {formatarReais(p.valor)} em {ddmm(p.data)}
                  {' '}· {p.motivo}{textoSobra(p.valor, c)}</p>
                <Botao disabled={salvando} onClick={() => void darBaixa(c, p)}>Dar baixa com este Pix</Botao>
                <Botao variante="secundario" onClick={() => setIgnorados(new Set(ignorados).add(`${c.cliente_id}|${p.linha_id}`))}>Não é</Botao>
              </div>
            ))}
          </li>
        ))}
      </ul>
    </section>
  )
}

/** Como fica a fatura se o Pix inteiro for deste cliente: parcial ou crédito. */
function textoSobra(valor: number, k: Pick<CandidatoCliente, 'em_aberto'>): string {
  const dif = Math.round((k.em_aberto - valor) * 100) / 100
  if (dif > 0) return ` · fica ${formatarReais(dif)} em aberto (parcial)`
  if (dif < 0) return ` · sobra ${formatarReais(-dif)} de crédito`
  return ''
}

function EditarBaixa({ l, sugerido, aoSalvar, aoErro }: { l: LinhaExtrato; sugerido: string | null; aoSalvar: () => void; aoErro: (m: string) => void }) {
  const opcoes = (useCarregar(listarClientesAtivos).dados ?? []).map((c) => ({
    valor: c.id, rotulo: c.nome, detalhe: [c.condominio?.nome, c.torre && `torre ${c.torre}`, c.apto && `apto ${c.apto}`].filter(Boolean).join(' · '),
  }))
  const [partes, setPartes] = useState<{ cliente: string | null; valor: string }[]>([
    { cliente: sugerido, valor: String(l.valor).replace('.', ',') },
  ])
  const soma = partes.reduce((s, p) => { const v = lerReais(p.valor) ?? 0; return s + (Number.isFinite(v) ? v : 0) }, 0)
  const falta = Math.round((l.valor - soma) * 100) / 100
  function mudar(i: number, p: Partial<{ cliente: string | null; valor: string }>) {
    setPartes(partes.map((x, j) => (j === i ? { ...x, ...p } : x)))
  }
  async function salvar() {
    const lista: { cliente_id: string; valor: number }[] = []
    for (const p of partes) {
      const valor = lerReais(p.valor)
      if (!p.cliente) { aoErro('Escolha o cliente.'); return }
      if (!valor || !Number.isFinite(valor) || valor <= 0) { aoErro('Digite o valor de cada cliente.'); return }
      lista.push({ cliente_id: p.cliente, valor })
    }
    try { await baixaClienteExtrato(l.id, lista); aoSalvar() } catch (e) { aoErro((e as Error).message) }
  }
  return (
    <div className="p-3 rounded border flex flex-col gap-2">
      {partes.map((p, i) => (
        <div key={i} className="flex flex-wrap items-end gap-3">
          <div className="grow min-w-60">
            <ListaBusca rotulo={partes.length > 1 ? `Cliente ${i + 1}` : 'Cliente'} opcoes={opcoes} valor={p.cliente}
              onChange={(v) => mudar(i, { cliente: v })} />
          </div>
          <label className="flex flex-col gap-1">
            <span className="text-sm font-semibold">Valor</span>
            <input className="campo w-32" inputMode="decimal" aria-label={`Valor do cliente ${i + 1}`} value={p.valor}
              onChange={(e) => mudar(i, { valor: e.target.value })} />
          </label>
          {partes.length > 1 && <Botao variante="secundario" onClick={() => setPartes(partes.filter((_, j) => j !== i))}>Tirar</Botao>}
        </div>
      ))}
      <p className="font-semibold">Banco {formatarReais(l.valor)} · clientes {formatarReais(soma)}
        {falta !== 0 && <span className="text-red-700"> · diferença {formatarReais(falta)}</span>}</p>
      <div className="flex flex-wrap gap-2">
        <Botao variante="secundario" onClick={() => setPartes([...partes, { cliente: null, valor: '' }])}>+ Cliente</Botao>
        <Botao onClick={() => void salvar()}>Dar baixa</Botao>
      </div>
    </div>
  )
}
