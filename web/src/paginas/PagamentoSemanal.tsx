import { useCallback, useEffect, useRef, useState } from 'react'
import { Link } from 'react-router'
import Botao from '../componentes/Botao'
import { useCarregar } from '../componentes/Carregavel'
import CampoDinheiro from '../componentes/CampoDinheiro'
import EnvioExtratos from '../componentes/EnvioExtratos'
import ListaBusca from '../componentes/ListaBusca'
import {
  apagarVale, carregarSemana, definirComissao, definirExtra, desmarcarPago, lancarVale, listarVansAtivas, marcarPago, marcarTodosPagos,
  type ComissaoSemana, type DadosSemana, type PessoaBanhoTosa, type ResultadoTodos, type ValeSemana,
} from '../dados/semana'
import { formatarReais } from '../lib/formatos'
import { formatarDuracao } from '../lib/ponto'
import { somarDiasData } from '../lib/pontoAdmin'
import { rotuloFuncao } from '../lib/prestadores'
import { motivoNaoPagar, rotuloAjusteSemana, rotuloG, segundaDe, totalSemana, type LinhaSemana } from '../lib/semana'
import { hojeSP } from '../lib/van'
import { peloResponsavel } from '../lib/empresa'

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

type Pessoa = Pick<LinhaSemana, 'prestador_id' | 'nome'>

/** Van onde o vale ou o extra entra no resultado do mês (R55): lista suspensa com busca. */
function CampoVan({ valor, onChange }: { valor: string | null; onChange: (v: string | null) => void }) {
  const { dados: vans } = useCarregar(listarVansAtivas)
  return <ListaBusca rotulo="Van" opcoes={(vans ?? []).map((v) => ({ valor: v.id, rotulo: v.nome }))} valor={valor} onChange={onChange} />
}

function FormExtra({ linha, aoSalvar, aoVoltar, semana }: {
  linha: Pessoa & Partial<Pick<LinhaSemana, 'extra' | 'motivo_extra'>>; semana: string; aoSalvar: () => void; aoVoltar: () => void
}) {
  const [valor, setValor] = useState<number | null>(linha.extra || null)
  const [motivo, setMotivo] = useState(linha.motivo_extra ?? '')
  const [van, setVan] = useState<string | null>(null)
  const [erro, setErro] = useState<string | null>(null)
  const [salvando, setSalvando] = useState(false)
  async function salvar() {
    const v = valor ?? 0
    if (v > 0 && !motivo.trim()) { setErro('Diga o motivo do extra.'); return }
    if (v > 0 && !van) { setErro('Escolha a van do extra.'); return }
    setErro(null)
    setSalvando(true)
    try {
      await definirExtra(linha.prestador_id, semana, v, motivo.trim(), v > 0 ? van : null)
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
      <CampoVan valor={van} onChange={setVan} />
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

/** Quem recebe a comissão e quanto (0 = sem comissão). Vale para a pendente e para mudar uma já definida. */
function FormComissao({ c, banhoTosa, aoSalvar, aoVoltar }: {
  c: ComissaoSemana; banhoTosa: PessoaBanhoTosa[]; aoSalvar: () => void; aoVoltar?: () => void
}) {
  const [pessoa, setPessoa] = useState<string | null>(c.prestador_id)
  const [valor, setValor] = useState<number | null>(c.valor)
  const [erro, setErro] = useState<string | null>(null)
  const [salvando, setSalvando] = useState(false)
  const opcoes = banhoTosa.filter((p) => p.ativo || p.id === c.prestador_id)
    .map((p) => ({ valor: p.id, rotulo: p.nome, detalhe: rotuloFuncao(p.funcao) }))
  async function salvar() {
    if (!pessoa) { setErro('Escolha quem recebe.'); return }
    if (valor == null) { setErro('Diga o valor (0 = sem comissão).'); return }
    setErro(null)
    setSalvando(true)
    try {
      await definirComissao(c.id, pessoa, valor)
    } catch (e) {
      setErro((e as Error).message)
      setSalvando(false)
      return
    }
    aoSalvar()
  }
  return (
    <div role="group" aria-label={`Comissão ${c.tipo} de ${c.pet}`} className="flex flex-col gap-2 rounded-xl border border-borda p-3 bg-fundo">
      <div className="grid sm:grid-cols-2 gap-2">
        <ListaBusca rotulo="Quem recebe" opcoes={opcoes} valor={pessoa} onChange={setPessoa} />
        <CampoDinheiro rotulo="Valor (0 = sem comissão)" valor={valor} onChange={setValor} />
      </div>
      {erro && <p role="alert" className="text-erro font-semibold">{erro}</p>}
      <div className="flex gap-2">
        <Botao disabled={salvando} onClick={() => void salvar()}>Salvar comissão</Botao>
        {aoVoltar && <Botao variante="secundario" onClick={aoVoltar}>Voltar</Botao>}
      </div>
    </div>
  )
}

const descreverComissao = (c: ComissaoSemana) => `${rotuloDia(c.data)} · ${c.van} · ${c.cliente} · ${c.pet} · ${c.tipo}`

function ComissoesPendentes({ lista, banhoTosa, recarregar }: {
  lista: ComissaoSemana[]; banhoTosa: PessoaBanhoTosa[]; recarregar: () => void
}) {
  return (
    <section aria-label="Comissões pendentes" className="rounded-2xl border-2 border-amarelo bg-white p-4 flex flex-col gap-3">
      <h2 className="text-xl font-bold">Comissões pendentes</h2>
      <p className="text-sm text-suave">Duas pessoas tinham a mesma comissão liberada, ou faltou a escala. Escolha quem recebe; só depois entra no total.</p>
      <ul className="flex flex-col gap-3">
        {lista.map((c) => (
          <li key={c.id} className="flex flex-col gap-2">
            <p className="font-semibold">{descreverComissao(c)} · {formatarReais(c.valor)}</p>
            <FormComissao c={c} banhoTosa={banhoTosa} aoSalvar={recarregar} />
          </li>
        ))}
      </ul>
    </section>
  )
}

function FormVale({ linha, de, ate, aoSalvar, aoVoltar }: {
  linha: Pessoa; de: string; ate: string; aoSalvar: () => void; aoVoltar: () => void
}) {
  const hoje = hojeSP()
  const max = ate < hoje ? ate : hoje
  const [data, setData] = useState(max)
  const [valor, setValor] = useState<number | null>(null)
  const [obs, setObs] = useState('')
  const [van, setVan] = useState<string | null>(null)
  const [erro, setErro] = useState<string | null>(null)
  const [salvando, setSalvando] = useState(false)
  async function salvar() {
    if (!valor || valor <= 0) { setErro('Diga o valor do vale.'); return }
    if (!data || data < de || data > max) { setErro('Escolha um dia desta semana, até hoje.'); return }
    if (!van) { setErro('Escolha a van do vale.'); return }
    setErro(null)
    setSalvando(true)
    try {
      await lancarVale(linha.prestador_id, data, valor, obs.trim(), van)
    } catch (e) {
      setErro((e as Error).message)
      setSalvando(false)
      return
    }
    aoSalvar()
  }
  return (
    <div role="group" aria-label={`Vale de ${linha.nome}`} className="flex flex-col gap-2 rounded-xl border border-borda p-3 bg-fundo">
      <div className="grid sm:grid-cols-2 gap-2">
        <label className="flex flex-col gap-1">
          <span className="font-semibold">Dia</span>
          <input type="date" className="campo" value={data} min={de} max={max} onChange={(e) => setData(e.target.value)} />
        </label>
        <CampoDinheiro rotulo="Valor do vale" valor={valor} onChange={setValor} />
      </div>
      <label className="flex flex-col gap-1">
        <span className="font-semibold">Observação</span>
        <input className="campo" value={obs} maxLength={300} onChange={(e) => setObs(e.target.value)} />
      </label>
      <CampoVan valor={van} onChange={setVan} />
      {erro && <p role="alert" className="text-erro font-semibold">{erro}</p>}
      <div className="flex gap-2">
        <Botao disabled={salvando} onClick={() => void salvar()}>Lançar vale</Botao>
        <Botao variante="secundario" onClick={aoVoltar}>Voltar</Botao>
      </div>
    </div>
  )
}

function FormApagarVale({ v, aoSalvar, aoVoltar }: { v: ValeSemana; aoSalvar: () => void; aoVoltar: () => void }) {
  const [motivo, setMotivo] = useState('')
  const [erro, setErro] = useState<string | null>(null)
  const [salvando, setSalvando] = useState(false)
  async function salvar() {
    if (!motivo.trim()) { setErro('Diga o motivo.'); return }
    setErro(null)
    setSalvando(true)
    try {
      await apagarVale(v.id, motivo.trim())
    } catch (e) {
      setErro((e as Error).message)
      setSalvando(false)
      return
    }
    aoSalvar()
  }
  return (
    <div role="group" aria-label={`Apagar vale de ${rotuloDia(v.data)}`} className="flex flex-col gap-2 rounded-xl border border-borda p-3 bg-fundo">
      <label className="flex flex-col gap-1">
        <span className="font-semibold">Motivo para apagar</span>
        <input className="campo" value={motivo} maxLength={300} onChange={(e) => setMotivo(e.target.value)} />
      </label>
      {erro && <p role="alert" className="text-erro font-semibold">{erro}</p>}
      <div className="flex gap-2">
        <Botao disabled={salvando} onClick={() => void salvar()}>Apagar vale</Botao>
        <Botao variante="secundario" onClick={aoVoltar}>Voltar</Botao>
      </div>
    </div>
  )
}

function Linha({ l, semana, de, ate, pagoPor, comissoes, vales, banhoTosa, editando, setEditando, recarregar }: {
  l: LinhaSemana; semana: string; de: string; ate: string; pagoPor: string | undefined
  comissoes: ComissaoSemana[]; vales: ValeSemana[]; banhoTosa: PessoaBanhoTosa[]
  editando: string | null; setEditando: (v: string | null) => void; recarregar: () => void
}) {
  const [detalhe, setDetalhe] = useState(false)
  const [erro, setErro] = useState<string | null>(null)
  const [pagando, setPagando] = useState(false)
  const naoPagar = motivoNaoPagar(l)
  const chaveExtra = `extra|${l.prestador_id}`
  const chaveDesmarcar = `desmarcar|${l.prestador_id}`
  const chaveVale = `vale|${l.prestador_id}`
  const fechar = () => { setEditando(null); recarregar() }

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
  if (l.g) partes.push(rotuloG(l.g, formatarReais))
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
      {/* correção que se anula (ganho e vale iguais) não aparece; o ganho dela conta na NF e no resultado (S03) */}
      {l.ajuste_semanas.filter((a) => a.valor !== 0).map((a) => (
        <p key={a.semana} className="text-sm">
          {rotuloAjusteSemana(a, dataCurta(somarDiasData(a.semana, -1)))}: {comSinal(a.valor)}
        </p>
      ))}
      {l.saldo_seguinte ? (
        <p className="text-sm font-semibold text-erro">
          Semana negativa ({comSinal(l.saldo_seguinte)}): paga com R$ 0, o desconto vai para a semana seguinte
        </p>
      ) : null}

      <div className="flex flex-wrap gap-2 text-sm">
        {l.van_avisou_diferenca && <span className="rounded-full bg-amarelo/40 px-3 py-1 font-semibold">Van avisou diferença na escala</span>}
        {l.ponto_pendente && (
          <Link to={`/admin/prestadores/ponto?dia=${de}`} className="rounded-full bg-erro-fundo px-3 py-1 font-semibold text-erro">
            Ponto pendente: corrigir
          </Link>
        )}
        {l.sem_valor && (
          <Link to={`/admin/prestadores/${l.prestador_id}`} className="rounded-full bg-erro-fundo px-3 py-1 font-semibold text-erro">
            Sem valor cadastrado
          </Link>
        )}
        {l.trabalhando_hoje && <span className="rounded-full bg-borda px-3 py-1">Trabalhando hoje</span>}
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <Botao variante="secundario" className="text-sm" aria-expanded={detalhe} onClick={() => setDetalhe(!detalhe)}>
          {detalhe ? 'Esconder dias' : 'Dia a dia'}
        </Botao>
        {editando !== chaveVale && (
          <Botao variante="secundario" className="text-sm" onClick={() => setEditando(chaveVale)}>+ Vale</Botao>
        )}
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
      {editando === chaveVale && (
        <FormVale linha={l} de={de} ate={ate} aoVoltar={() => setEditando(null)} aoSalvar={fechar} />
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
            if (d.comissoes_g) itens.push(`G do mês ${formatarReais(d.comissoes_g)}`)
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

      {detalhe && comissoes.length > 0 && (
        <div className="flex flex-col gap-1">
          <h3 className="font-semibold">Comissões</h3>
          <ul aria-label={`Comissões de ${l.nome}`} className="flex flex-col divide-y divide-borda text-sm">
            {comissoes.map((c) => (
              <li key={c.id} className="py-1 flex flex-col gap-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span>
                    {descreverComissao(c)} · {c.valor === 0 ? 'sem comissão' : formatarReais(c.valor)}
                    {c.definida_pelo_carlos && <span className="text-suave"> (definida {peloResponsavel()})</span>}
                    {c.g && <span className="text-suave"> (G: pago na semana do último sábado do mês)</span>}
                  </span>
                  {editando !== `comissao|${c.id}` && (
                    <Botao variante="secundario" className="text-sm" aria-label={`Mudar comissão ${c.tipo} de ${c.pet}`}
                      onClick={() => setEditando(`comissao|${c.id}`)}>Mudar</Botao>
                  )}
                </div>
                {editando === `comissao|${c.id}` && (
                  <FormComissao c={c} banhoTosa={banhoTosa} aoVoltar={() => setEditando(null)} aoSalvar={fechar} />
                )}
              </li>
            ))}
          </ul>
        </div>
      )}

      {detalhe && vales.length > 0 && (
        <div className="flex flex-col gap-1">
          <h3 className="font-semibold">Vales</h3>
          <ul aria-label={`Vales de ${l.nome}`} className="flex flex-col divide-y divide-borda text-sm">
            {vales.map((v) => (
              <li key={v.id} className="py-1 flex flex-col gap-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span>
                    {rotuloDia(v.data)} · {formatarReais(v.valor)} · {v.origem === 'caixa' ? 'caixa da van' : `lançado ${peloResponsavel()}`}
                    {v.obs ? ` · ${v.obs}` : ''}
                  </span>
                  {editando !== `apagar|${v.id}` && (
                    <Botao variante="secundario" className="text-sm" aria-label={`Apagar vale de ${rotuloDia(v.data)}`}
                      onClick={() => setEditando(`apagar|${v.id}`)}>Apagar</Botao>
                  )}
                </div>
                {editando === `apagar|${v.id}` && (
                  <FormApagarVale v={v} aoVoltar={() => setEditando(null)} aoSalvar={fechar} />
                )}
              </li>
            ))}
          </ul>
        </div>
      )}
    </li>
  )
}

/** Vale ou extra para quem ainda não está na semana (R53): escolher a pessoa e depois o lançamento. */
function OutraPessoa({ ativos, naSemana, semana, de, ate, aoSalvar, aoVoltar }: {
  ativos: { id: string; nome: string }[]; naSemana: Set<string>; semana: string; de: string; ate: string
  aoSalvar: () => void; aoVoltar: () => void
}) {
  const [pessoa, setPessoa] = useState<string | null>(null)
  const [tipo, setTipo] = useState<'vale' | 'extra' | null>(null)
  const opcoes = ativos.filter((p) => !naSemana.has(p.id)).map((p) => ({ valor: p.id, rotulo: p.nome }))
  const escolhida = ativos.find((p) => p.id === pessoa)
  const linha = escolhida ? { prestador_id: escolhida.id, nome: escolhida.nome } : null
  return (
    <section aria-label="Vale ou extra para outra pessoa" className="flex flex-col gap-2 rounded-2xl border border-borda bg-white p-4">
      <h2 className="font-bold">Vale ou extra para outra pessoa</h2>
      {opcoes.length === 0 ? <p className="text-suave">Todos os prestadores ativos já estão na semana.</p> : (
        <ListaBusca rotulo="Pessoa" opcoes={opcoes} valor={pessoa} onChange={(v) => { setPessoa(v); setTipo(null) }} />
      )}
      {linha && !tipo && (
        <div className="flex gap-2">
          <Botao variante="secundario" onClick={() => setTipo('vale')}>+ Vale</Botao>
          <Botao variante="secundario" onClick={() => setTipo('extra')}>+ Extra</Botao>
        </div>
      )}
      {linha && tipo === 'vale' && <FormVale linha={linha} de={de} ate={ate} aoVoltar={() => setTipo(null)} aoSalvar={aoSalvar} />}
      {linha && tipo === 'extra' && <FormExtra linha={linha} semana={semana} aoVoltar={() => setTipo(null)} aoSalvar={aoSalvar} />}
      {!tipo && <Botao variante="secundario" className="self-start" onClick={aoVoltar}>Voltar</Botao>}
    </section>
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
  const [extratos, setExtratos] = useState(false)
  const editandoRef = useRef(editando)
  const semanaRef = useRef(semana)
  useEffect(() => { editandoRef.current = editando; semanaRef.current = semana })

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

  useEffect(() => { setDados(null); setResultado(null); setConfirmarTodos(false); setExtratos(false); void carregar() }, [carregar])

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
  const pendentes = dados?.comissoes.filter((c) => c.pendente) ?? []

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
          {pessoas.length > 0 && !extratos && (
            <Botao variante="secundario" className="self-start" onClick={() => setExtratos(true)}>
              Enviar extrato da semana a cada um
            </Botao>
          )}
          {extratos && <EnvioExtratos pessoas={pessoas} comissoes={dados.comissoes} de={r.de} ate={r.ate} aoFechar={() => setExtratos(false)} />}
          {pendentes.length > 0 && (
            <ComissoesPendentes lista={pendentes} banhoTosa={dados.banhoTosa} recarregar={() => void carregar()} />
          )}
          {pessoas.length === 0 && <p className="text-suave">Ninguém trabalhou nesta semana.</p>}
          {editando !== 'outra' && (
            <Botao variante="secundario" className="self-start" onClick={() => setEditando('outra')}>
              + Vale ou extra para outra pessoa
            </Botao>
          )}
          {editando === 'outra' && (
            <OutraPessoa ativos={dados.ativos} naSemana={new Set(pessoas.map((p) => p.prestador_id))} semana={r.semana}
              de={r.de} ate={r.ate} aoVoltar={() => setEditando(null)} aoSalvar={() => { setEditando(null); void carregar() }} />
          )}
          {pessoas.length > 0 && (
            <ul className="bg-white rounded-2xl border border-borda divide-y divide-borda">
              {pessoas.map((l) => (
                <Linha key={l.prestador_id} l={l} semana={r.semana} de={r.de} ate={r.ate} pagoPor={dados.pagoPor[l.prestador_id]}
                  comissoes={dados.comissoes.filter((c) => !c.pendente && c.prestador_id === l.prestador_id)}
                  vales={dados.vales.filter((v) => v.prestador_id === l.prestador_id)} banhoTosa={dados.banhoTosa}
                  editando={editando} setEditando={setEditando} recarregar={() => void carregar()} />
              ))}
            </ul>
          )}
        </>
      )}
    </main>
  )
}
