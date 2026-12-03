import { useCallback, useEffect, useRef, useState } from 'react'
import { Link } from 'react-router'
import Botao from '../componentes/Botao'
import CampoDinheiro from '../componentes/CampoDinheiro'
import {
  carregarSemana, definirExtra, desmarcarPago, marcarPago, marcarTodosPagos, type DadosSemana, type ResultadoTodos,
} from '../dados/semana'
import { formatarReais } from '../lib/formatos'
import { formatarDuracao } from '../lib/ponto'
import { somarDiasData } from '../lib/pontoAdmin'
import { rotuloFuncao } from '../lib/prestadores'
import { motivoNaoPagar, segundaDe, totalSemana, type LinhaSemana } from '../lib/semana'
import { hojeSP } from '../lib/van'

const DIAS = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb']
const rotuloDia = (data: string) => {
  const [, m, d] = data.split('-')
  return `${DIAS[new Date(`${data}T12:00:00Z`).getUTCDay()]} ${d}/${m}`
}
const dataCurta = (data: string) => data.split('-').reverse().slice(0, 2).join('/')
const quando = (iso: string) => new Date(iso).toLocaleString('pt-BR', {
  day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit', timeZone: 'America/Sao_Paulo',
}).replace(',', ' às')
const comSinal = (v: number) => `${v < 0 ? '−' : '+'} ${formatarReais(Math.abs(v))}`

/** Semana em andamento: recarrega sozinha a cada minuto (PROVISÓRIA, D-075). */
const RECARREGAR_MS = 60_000

function FormExtra({ linha, aoSalvar, aoVoltar, semana }: {
  linha: LinhaSemana; semana: string; aoSalvar: () => void; aoVoltar: () => void
}) {
  const [valor, setValor] = useState<number | null>(linha.extra || null)
  const [motivo, setMotivo] = useState(linha.motivo_extra ?? '')
  const [erro, setErro] = useState<string | null>(null)
  const [salvando, setSalvando] = useState(false)
  async function salvar() {
    const v = valor ?? 0
    if (v > 0 && !motivo.trim()) { setErro('Diga o motivo do extra.'); return }
    setErro(null)
    setSalvando(true)
    try {
      await definirExtra(linha.prestador_id, semana, v, motivo.trim())
    } catch (e) {
      setErro((e as Error).message)
      setSalvando(false)
      return
    }
    aoSalvar()
  }
  return (
    <div role="group" aria-label={`Extra de ${linha.nome}`} className="flex flex-col gap-2 rounded-xl border border-borda p-3 bg-fundo">
      <CampoDinheiro rotulo="Valor do extra" valor={valor} onChange={setValor} />
      <label className="flex flex-col gap-1">
        <span className="font-semibold">Motivo</span>
        <input className="campo" value={motivo} maxLength={300} onChange={(e) => setMotivo(e.target.value)} />
      </label>
      <p className="text-sm text-suave">Para tirar o extra, deixe o valor vazio. Desconto é lançado como vale.</p>
      {erro && <p role="alert" className="text-erro font-semibold">{erro}</p>}
      <div className="flex gap-2">
        <Botao disabled={salvando} onClick={() => void salvar()}>Salvar extra</Botao>
        <Botao variante="secundario" onClick={aoVoltar}>Voltar</Botao>
      </div>
    </div>
  )
}

function FormDesmarcar({ linha, semana, aoSalvar, aoVoltar }: {
  linha: LinhaSemana; semana: string; aoSalvar: () => void; aoVoltar: () => void
}) {
  const [motivo, setMotivo] = useState('')
  const [erro, setErro] = useState<string | null>(null)
  const [salvando, setSalvando] = useState(false)
  async function salvar() {
    if (!motivo.trim()) { setErro('Diga o motivo.'); return }
    setErro(null)
    setSalvando(true)
    try {
      await desmarcarPago(linha.prestador_id, semana, motivo.trim())
    } catch (e) {
      setErro((e as Error).message)
      setSalvando(false)
      return
    }
    aoSalvar()
  }
  return (
    <div role="group" aria-label={`Desmarcar pago de ${linha.nome}`} className="flex flex-col gap-2 rounded-xl border border-borda p-3 bg-fundo">
      <label className="flex flex-col gap-1">
        <span className="font-semibold">Motivo para desmarcar</span>
        <input className="campo" value={motivo} maxLength={300} onChange={(e) => setMotivo(e.target.value)} />
      </label>
      {erro && <p role="alert" className="text-erro font-semibold">{erro}</p>}
      <div className="flex gap-2">
        <Botao disabled={salvando} onClick={() => void salvar()}>Desmarcar pago</Botao>
        <Botao variante="secundario" onClick={aoVoltar}>Voltar</Botao>
      </div>
    </div>
  )
}

function Linha({ l, semana, de, pagoPor, editando, setEditando, recarregar }: {
  l: LinhaSemana; semana: string; de: string; pagoPor: string | undefined
  editando: string | null; setEditando: (v: string | null) => void; recarregar: () => void
}) {
  const [detalhe, setDetalhe] = useState(false)
  const [erro, setErro] = useState<string | null>(null)
  const [pagando, setPagando] = useState(false)
  const naoPagar = motivoNaoPagar(l)
  const chaveExtra = `extra|${l.prestador_id}`
  const chaveDesmarcar = `desmarcar|${l.prestador_id}`

  async function pagar() {
    setErro(null)
    setPagando(true)
    try {
      await marcarPago(l.prestador_id, semana, l.total)
    } catch (e) {
      setErro((e as Error).message)
    }
    setPagando(false)
    recarregar()
  }

  const partes: string[] = []
  if (l.diarias || l.valor_diarias) partes.push(`${l.diarias} ${l.diarias === 1 ? 'diária' : 'diárias'} ${formatarReais(l.valor_diarias)}`)
  if (l.minutos || l.valor_horas) partes.push(`${formatarDuracao(l.minutos)} ${formatarReais(l.valor_horas)}`)
  if (l.comissoes) partes.push(`comissões ${formatarReais(l.comissoes)}`)
  if (l.extra) partes.push(`extra ${formatarReais(l.extra)}`)
  if (l.vales) partes.push(`vales − ${formatarReais(l.vales)}`)

  return (
    <li aria-label={l.nome} className={`p-4 flex flex-col gap-2 ${l.congelado ? 'bg-fundo' : ''}`}>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <p className="font-semibold text-lg">
            {l.nome} <span className="text-sm font-normal text-suave">{rotuloFuncao(l.funcao)}</span>
          </p>
          <p className="text-sm">{partes.join(' · ') || 'Nada lançado'}</p>
        </div>
        <p className="text-xl font-bold" aria-label={`Total de ${l.nome}`}>{formatarReais(l.total)}</p>
      </div>

      {l.extra > 0 && l.motivo_extra && <p className="text-sm text-suave">Extra: {l.motivo_extra}</p>}
      {l.ajuste !== 0 && <p className="text-sm">Ajuste {comSinal(l.ajuste)}{l.motivo_ajuste ? ` · ${l.motivo_ajuste}` : ''}</p>}
      {l.ajuste_semanas.map((a) => (
        <p key={a.semana} className="text-sm">
          Correção da semana paga de {dataCurta(somarDiasData(a.semana, -1))}: {comSinal(a.valor)}
        </p>
      ))}

      <div className="flex flex-wrap gap-2 text-sm">
        {l.van_avisou_diferenca && <span className="rounded-full bg-amarelo/40 px-3 py-1 font-semibold">Van avisou diferença na escala</span>}
        {l.ponto_pendente && (
          <Link to={`/admin/ponto?dia=${de}`} className="rounded-full bg-[#fcebea] px-3 py-1 font-semibold text-erro">
            Ponto pendente: corrigir
          </Link>
        )}
        {l.sem_valor && (
          <Link to={`/admin/prestadores/${l.prestador_id}`} className="rounded-full bg-[#fcebea] px-3 py-1 font-semibold text-erro">
            Sem valor cadastrado
          </Link>
        )}
        {l.trabalhando_hoje && <span className="rounded-full bg-borda px-3 py-1">Trabalhando hoje</span>}
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <Botao variante="secundario" className="text-sm" aria-expanded={detalhe} onClick={() => setDetalhe(!detalhe)}>
          {detalhe ? 'Esconder dias' : 'Dia a dia'}
        </Botao>
        {l.congelado ? (
          <>
            <p className="font-semibold">
              ✓ Pago{l.pago_em ? ` em ${quando(l.pago_em)}` : ''}{pagoPor ? ` por ${pagoPor}` : ''}
            </p>
            {editando !== chaveDesmarcar && (
              <Botao variante="secundario" className="text-sm" onClick={() => setEditando(chaveDesmarcar)}>Desmarcar</Botao>
            )}
          </>
        ) : (
          <>
            {editando !== chaveExtra && (
              <Botao variante="secundario" className="text-sm" onClick={() => setEditando(chaveExtra)}>
                {l.extra ? 'Mudar extra' : '+ Extra'}
              </Botao>
            )}
            <Botao disabled={!!naoPagar || pagando} aria-label={`Marcar ${l.nome} como pago`} onClick={() => void pagar()}>
              Pago
            </Botao>
          </>
        )}
      </div>
      {!l.congelado && naoPagar && <p className="text-sm text-suave">Ainda não dá para pagar: {naoPagar}.</p>}
      {erro && <p role="alert" className="text-erro font-semibold">{erro}</p>}

      {editando === chaveExtra && (
        <FormExtra linha={l} semana={semana} aoVoltar={() => setEditando(null)} aoSalvar={() => { setEditando(null); recarregar() }} />
      )}
      {editando === chaveDesmarcar && (
        <FormDesmarcar linha={l} semana={semana} aoVoltar={() => setEditando(null)} aoSalvar={() => { setEditando(null); recarregar() }} />
      )}

      {detalhe && (
        <ul aria-label={`Dias de ${l.nome}`} className="flex flex-col divide-y divide-borda text-sm">
          {l.dias.length === 0 && <li className="py-1 text-suave">Nenhum dia na semana.</li>}
          {l.dias.map((d) => {
            const itens: string[] = []
            if (d.diaria) itens.push(`diária ${formatarReais(d.diaria)}`)
            if (d.ponto_pendente) itens.push('ponto pendente (fora do total)')
            else if (d.minutos || d.valor_horas) itens.push(`${formatarDuracao(d.minutos)} ${formatarReais(d.valor_horas)}`)
            if (d.comissoes) itens.push(`comissões ${formatarReais(d.comissoes)}`)
            if (d.vales) itens.push(`vale − ${formatarReais(d.vales)}`)
            if (d.sem_valor) itens.push('sem valor cadastrado')
            if (d.van_avisou_diferenca) itens.push('van avisou diferença')
            return (
              <li key={d.data} className={`py-1 ${d.ponto_pendente ? 'text-erro' : ''}`}>
                <span className="font-semibold">{rotuloDia(d.data)}</span> · {itens.join(' · ') || '—'}
              </li>
            )
          })}
        </ul>
      )}
    </li>
  )
}

export default function PagamentoSemanal() {
  const atual = segundaDe(hojeSP())
  const [semana, setSemana] = useState(atual)
  const [dados, setDados] = useState<DadosSemana | null>(null)
  const [erro, setErro] = useState<string | null>(null)
  const [editando, setEditando] = useState<string | null>(null)
  const [confirmarTodos, setConfirmarTodos] = useState(false)
  const [resultado, setResultado] = useState<ResultadoTodos | null>(null)
  const editandoRef = useRef(editando)
  editandoRef.current = editando
  const semanaRef = useRef(semana)
  semanaRef.current = semana

  const carregar = useCallback(async () => {
    try {
      const d = await carregarSemana(semana)
      if (semanaRef.current !== semana) return // trocou de semana enquanto carregava
      setDados(d)
      setErro(null)
    } catch (e) {
      setErro((e as Error).message)
    }
  }, [semana])

  useEffect(() => { setDados(null); setResultado(null); setConfirmarTodos(false); void carregar() }, [carregar])

  // semana em andamento: atualiza sozinha (sem atrapalhar quem está preenchendo um formulário)
  useEffect(() => {
    if (semana !== atual) return
    const t = setInterval(() => { if (!editandoRef.current) void carregar() }, RECARREGAR_MS)
    const foco = () => { if (!editandoRef.current) void carregar() }
    window.addEventListener('focus', foco)
    return () => { clearInterval(t); window.removeEventListener('focus', foco) }
  }, [semana, atual, carregar])

  const r = dados?.resumo
  const pessoas = r?.pessoas ?? []
  const aPagar = pessoas.filter((p) => !p.congelado)
  const podemPagar = aPagar.filter((p) => !motivoNaoPagar(p))

  async function pagarTodos() {
    setConfirmarTodos(false)
    try {
      setResultado(await marcarTodosPagos(semana))
    } catch (e) {
      setErro((e as Error).message)
    }
    void carregar()
  }

  return (
    <main className="p-4 sm:p-6 flex flex-col gap-4 max-w-3xl w-full mx-auto">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <h1 className="text-3xl font-bold">Pagamento semanal</h1>
        <Link to="/admin/prestadores" className="text-sm">Voltar para prestadores</Link>
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <Botao variante="secundario" aria-label="Semana anterior" onClick={() => setSemana(somarDiasData(semana, -7))}>←</Botao>
        <p className="font-semibold">
          Semana de {rotuloDia(somarDiasData(semana, -1))} a {rotuloDia(somarDiasData(semana, 5))}
          {semana === atual && <span className="ml-2 text-sm font-normal text-suave">(em andamento)</span>}
        </p>
        <Botao variante="secundario" aria-label="Semana seguinte" disabled={semana >= atual}
          onClick={() => setSemana(somarDiasData(semana, 7))}>→</Botao>
      </div>
      <p className="text-sm text-suave">Diárias + horas + comissões + extra − vales. Domingo conta na semana seguinte. Semana paga fica congelada; correção depois entra como ajuste na semana em aberto.</p>

      {erro && <p role="alert" className="text-erro font-semibold">{erro}</p>}
      {!dados && !erro && <p className="text-suave">Carregando…</p>}

      {r && (
        <>
          <div className="rounded-2xl border border-borda bg-white p-4 flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="text-sm text-suave">Total da semana</p>
              <p className="text-2xl font-bold" aria-label="Total da semana">{formatarReais(totalSemana(pessoas))}</p>
              {aPagar.length > 0 && <p className="text-sm">{aPagar.length} a pagar · {pessoas.length - aPagar.length} pagos</p>}
            </div>
            {aPagar.length > 0 && !confirmarTodos && (
              <Botao disabled={podemPagar.length === 0} onClick={() => setConfirmarTodos(true)}>Marcar todos como pagos</Botao>
            )}
            {confirmarTodos && (
              <div role="group" aria-label="Confirmar pagar todos" className="flex flex-col gap-2">
                <p className="font-semibold">
                  Marcar {podemPagar.length} {podemPagar.length === 1 ? 'pessoa como paga' : 'pessoas como pagas'}{' '}
                  ({formatarReais(totalSemana(podemPagar))})?
                </p>
                <div className="flex gap-2">
                  <Botao onClick={() => void pagarTodos()}>Confirmar</Botao>
                  <Botao variante="secundario" onClick={() => setConfirmarTodos(false)}>Voltar</Botao>
                </div>
              </div>
            )}
          </div>
          {resultado && (
            <div role="status" className="rounded-xl border border-borda bg-white p-3">
              <p className="font-semibold">{resultado.pagos} {resultado.pagos === 1 ? 'pessoa marcada como paga' : 'pessoas marcadas como pagas'}.</p>
              {resultado.pulados.length > 0 && (
                <ul className="text-sm">
                  {resultado.pulados.map((p) => <li key={p.nome}>{p.nome} ficou de fora: {p.motivo}.</li>)}
                </ul>
              )}
            </div>
          )}
          {r.comissoes_pendentes > 0 && (
            <p className="rounded-xl bg-amarelo/30 p-3 text-sm font-semibold">
              {r.comissoes_pendentes} {r.comissoes_pendentes === 1 ? 'comissão pendente' : 'comissões pendentes'} nesta semana (ainda fora do total: falta dizer quem recebe).
            </p>
          )}
          {pessoas.length === 0 && <p className="text-suave">Ninguém trabalhou nesta semana.</p>}
          {pessoas.length > 0 && (
            <ul className="bg-white rounded-2xl border border-borda divide-y divide-borda">
              {pessoas.map((l) => (
                <Linha key={l.prestador_id} l={l} semana={r.semana} de={r.de} pagoPor={dados.pagoPor[l.prestador_id]}
                  editando={editando} setEditando={setEditando} recarregar={() => void carregar()} />
              ))}
            </ul>
          )}
        </>
      )}
    </main>
  )
}
