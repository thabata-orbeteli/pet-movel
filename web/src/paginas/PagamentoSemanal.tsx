import AbasPrestadores from '../componentes/AbasPrestadores'
import { useCallback, useEffect, useRef, useState } from 'react'
import { Link } from 'react-router'
import Botao from '../componentes/Botao'
import { useCarregar } from '../componentes/Carregavel'
import CampoDinheiro from '../componentes/CampoDinheiro'
import EnvioExtratos from '../componentes/EnvioExtratos'
import ListaBusca from '../componentes/ListaBusca'
import {
  adiarVale, adicionarExtra, apagarVale, carregarSemana, definirComissao, desmarcarPago, lancarVale, listarVansAtivas, marcarPago, marcarTodosPagos, removerExtra,
  type ComissaoSemana, type DadosSemana, type PessoaBanhoTosa, type ResultadoTodos, type ValeSemana,
} from '../dados/semana'
import { formatarReais } from '../lib/formatos'
import { formatarDuracao } from '../lib/ponto'
import { somarDiasData } from '../lib/pontoAdmin'
import { rotuloFuncao } from '../lib/prestadores'
import { aReceberDaLinha, extrasDaLinha, motivoNaoPagar, reservaDaLinha, rotuloAjusteSemana, rotuloG, segundaDe, totalSemana, valesDaLinha, type LinhaSemana } from '../lib/semana'
import { hojeSP } from '../lib/van'
import { peloResponsavel } from '../lib/empresa'
import SeletorSemana, { useSemanaNoEndereco } from '../componentes/SeletorSemana'
import AvisosDoAssunto from '../componentes/AvisosDoAssunto'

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

type Pessoa = Pick<LinhaSemana, 'prestador_id' | 'nome'> & { congelado?: boolean }

/** Van onde o vale ou o extra entra no resultado do mês (R55): lista suspensa com busca. */
function CampoVan({ valor, onChange }: { valor: string | null; onChange: (v: string | null) => void }) {
  const { dados: vans } = useCarregar(listarVansAtivas)
  return <ListaBusca rotulo="Van" opcoes={(vans ?? []).map((v) => ({ valor: v.id, rotulo: v.nome }))} valor={valor} onChange={onChange} />
}

/** Lança mais um extra (vários por pessoa na semana; Thábata 18/12/2026). */
function FormExtra({ linha, aoSalvar, aoVoltar, semana }: {
  linha: Pessoa & Partial<Pick<LinhaSemana, 'extra' | 'van_extra'>>; semana: string; aoSalvar: () => void; aoVoltar: () => void
}) {
  const [valor, setValor] = useState<number | null>(null)
  const [motivo, setMotivo] = useState('')
  const [van, setVan] = useState<string | null>(linha.van_extra ?? null)
  const [erro, setErro] = useState<string | null>(null)
  const [salvando, setSalvando] = useState(false)
  const outrosExtras = (linha.extra ?? 0) > 0
  async function salvar() {
    const v = valor ?? 0
    if (v <= 0) { setErro('Digite o valor do extra.'); return }
    if (!van) { setErro('Escolha a van do extra.'); return }
    setErro(null)
    setSalvando(true)
    try {
      await adicionarExtra(linha.prestador_id, semana, v, motivo.trim() || 'Extra', van)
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
        <span className="font-semibold">Motivo (opcional)</span>
        <input className="campo" value={motivo} maxLength={300} placeholder="Ex.: Diária de 30/11" onChange={(e) => setMotivo(e.target.value)} />
      </label>
      <CampoVan valor={van} onChange={setVan} />
      <p className="text-sm text-suave">
        {outrosExtras ? 'Soma com os extras que já estão na semana. A van vale para todos os extras da pessoa nesta semana. ' : ''}
        Desconto é lançado como vale.
      </p>
      {erro && <p role="alert" className="text-erro font-semibold">{erro}</p>}
      <div className="flex gap-2">
        <Botao disabled={salvando} onClick={() => void salvar()}>Salvar extra</Botao>
        <Botao variante="voltar" onClick={aoVoltar}>Voltar</Botao>
      </div>
    </div>
  )
}

/** Um extra da semana, com "Tirar" enquanto a semana está em aberto. */
function ItemExtra({ id, valor, motivo, nome, podeTirar, aoTirar }: {
  id: string | null; valor: number; motivo: string | null; nome: string; podeTirar: boolean; aoTirar: () => void
}) {
  const [erro, setErro] = useState<string | null>(null)
  const [tirando, setTirando] = useState(false)
  async function tirar() {
    if (!id) return
    setErro(null)
    setTirando(true)
    try {
      await removerExtra(id)
    } catch (e) {
      setErro((e as Error).message)
      setTirando(false)
      return
    }
    aoTirar()
  }
  return (
    <li className="flex flex-wrap items-center gap-2 text-sm">
      <span>Extra {formatarReais(valor)}{motivo ? ` · ${motivo}` : ''}</span>
      {podeTirar && id && (
        <Botao variante="secundario" className="text-sm" disabled={tirando} aria-label={`Tirar extra ${motivo ?? ''} de ${nome}`.replace(/\s+/g, ' ')}
          onClick={() => void tirar()}>
          Tirar
        </Botao>
      )}
      {erro && <span role="alert" className="text-erro font-semibold">{erro}</span>}
    </li>
  )
}

function FormDesmarcar({ linha, semana, aoSalvar, aoVoltar }: {
  linha: LinhaSemana; semana: string; aoSalvar: () => void; aoVoltar: () => void
}) {
  const [motivo, setMotivo] = useState('')
  const [erro, setErro] = useState<string | null>(null)
  const [salvando, setSalvando] = useState(false)
  async function salvar() {
    setErro(null)
    setSalvando(true)
    try {
      await desmarcarPago(linha.prestador_id, semana, motivo.trim() || 'Desmarcado pelo administrador')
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
        <span className="font-semibold">Motivo para desmarcar (opcional)</span>
        <input className="campo" value={motivo} maxLength={300} onChange={(e) => setMotivo(e.target.value)} />
      </label>
      {erro && <p role="alert" className="text-erro font-semibold">{erro}</p>}
      <div className="flex gap-2">
        <Botao disabled={salvando} onClick={() => void salvar()}>Desmarcar pago</Botao>
        <Botao variante="voltar" onClick={aoVoltar}>Voltar</Botao>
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
        {aoVoltar && <Botao variante="voltar" onClick={aoVoltar}>Voltar</Botao>}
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
      <p className="text-sm text-suave">Comissão sem dono certo. Escolha quem recebe.</p>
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
  const [proxima, setProxima] = useState(false)
  const [erro, setErro] = useState<string | null>(null)
  const [salvando, setSalvando] = useState(false)
  async function salvar() {
    if (!valor || valor <= 0) { setErro('Diga o valor do vale.'); return }
    if (!data || data < de || data > max) { setErro('Escolha um dia desta semana, até hoje.'); return }
    if (!van) { setErro('Escolha a van do vale.'); return }
    setErro(null)
    setSalvando(true)
    try {
      await lancarVale(linha.prestador_id, data, valor, obs.trim(), van, proxima)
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
      {/* semana paga: o vale já entra sozinho na seguinte, como correção */}
      {!linha.congelado && (
        <label className="flex min-h-11 items-center gap-2">
          <input type="checkbox" className="size-5" checked={proxima} onChange={(e) => setProxima(e.target.checked)} />
          <span>Descontar na próxima semana</span>
        </label>
      )}
      {erro && <p role="alert" className="text-erro font-semibold">{erro}</p>}
      <div className="flex gap-2">
        <Botao disabled={salvando} onClick={() => void salvar()}>Lançar vale</Botao>
        <Botao variante="voltar" onClick={aoVoltar}>Voltar</Botao>
      </div>
    </div>
  )
}

function FormApagarVale({ v, aoSalvar, aoVoltar }: { v: ValeSemana; aoSalvar: () => void; aoVoltar: () => void }) {
  const [motivo, setMotivo] = useState('')
  const [erro, setErro] = useState<string | null>(null)
  const [salvando, setSalvando] = useState(false)
  async function salvar() {
    setErro(null)
    setSalvando(true)
    try {
      await apagarVale(v.id, motivo.trim() || 'Apagado pelo administrador')
    } catch (e) {
      setErro((e as Error).message)
      setSalvando(false)
      return
    }
    aoSalvar()
  }
  return (
    <div role="group" aria-label={`Apagar vale de ${rotuloDia(v.data)}`} className="flex flex-col gap-2 rounded-xl border border-borda p-3 bg-fundo">
      {v.origem === 'caixa' && (
        <p className="text-sm">
          Sai também do caixa da van de {dataCurta(v.data)}, e o saldo sobe {formatarReais(v.valor)}. Se o dinheiro saiu mesmo e
          só a pessoa está errada, lance o vale certo em Caixa das vans.
        </p>
      )}
      <label className="flex flex-col gap-1">
        <span className="font-semibold">Motivo para apagar (opcional)</span>
        <input className="campo" value={motivo} maxLength={300} onChange={(e) => setMotivo(e.target.value)} />
      </label>
      {erro && <p role="alert" className="text-erro font-semibold">{erro}</p>}
      <div className="flex gap-2">
        <Botao variante="perigo" disabled={salvando} onClick={() => void salvar()} aria-label="Apagar vale">Apagar</Botao>
        <Botao variante="voltar" onClick={aoVoltar}>Voltar</Botao>
      </div>
    </div>
  )
}

/** Vales da semana que o Carlos passou para descontar na seguinte (não os que vieram da anterior). */
function somarValesAdiados(vales: ValeSemana[], semana: string): number {
  return vales.reduce((t, v) => t + (v.descontar_em && v.descontar_em !== semana ? Math.round(v.valor * 100) : 0), 0) / 100
}

function Linha({ l, semana, de, ate, pagoPor, comissoes, comissoesSemana, vales, banhoTosa, editando, setEditando, recarregar }: {
  l: LinhaSemana; semana: string; de: string; ate: string; pagoPor: string | undefined
  comissoes: ComissaoSemana[]; comissoesSemana: ComissaoSemana[]; vales: ValeSemana[]; banhoTosa: PessoaBanhoTosa[]
  editando: string | null; setEditando: (v: string | null) => void; recarregar: () => void
}) {
  const [detalhe, setDetalhe] = useState(false)
  const [erro, setErro] = useState<string | null>(null)
  const [pagando, setPagando] = useState(false)
  const naoPagar = motivoNaoPagar(l)
  const reserva = reservaDaLinha(l)
  const valeAdiado = somarValesAdiados(vales, semana)
  const chaveExtra = `extra|${l.prestador_id}`
  const chaveDesmarcar = `desmarcar|${l.prestador_id}`
  const chaveVale = `vale|${l.prestador_id}`
  const chaveExtrato = `extrato|${l.prestador_id}`
  const fechar = () => { setEditando(null); recarregar() }
  // diária de dia escalado que ainda não chegou (Thábata 18/12): conta no total como previsto
  const hoje = hojeSP()
  const previstos = l.congelado ? [] : l.dias.filter((d) => d.data > hoje && d.diaria)

  const [adiando, setAdiando] = useState(false)
  async function adiar(v: ValeSemana, sim: boolean) {
    setErro(null)
    setAdiando(true)
    try {
      await adiarVale(v.id, sim)
    } catch (e) {
      setErro((e as Error).message)
    }
    setAdiando(false)
    recarregar()
  }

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

  // quem não trabalhou e não tem reserva usada não tem o que mandar (mesma regra da fila)
  const botaoExtrato = (!l.so_reserva || reserva > 0) && editando !== chaveExtrato && (
    <Botao variante="secundario" className="text-sm" aria-label={`Extrato de ${l.nome}`} onClick={() => setEditando(chaveExtrato)}>Extrato</Botao>
  )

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
          <p className="text-sm">{partes.join(' · ') || (l.so_reserva ? 'Não trabalhou na semana' : 'Nada lançado')}</p>
        </div>
        <p className="text-xl font-bold" aria-label={`Total de ${l.nome}`}>{formatarReais(l.total)}</p>
      </div>

      {l.extra > 0 && (
        <ul aria-label={`Extras de ${l.nome}`} className="flex flex-col gap-1">
          {(l.extras && l.extras.length > 0 ? l.extras : extrasDaLinha(l).map((e) => ({ ...e, id: null }))).map((e, i) => (
            <ItemExtra key={e.id ?? i} id={e.id} valor={e.valor} motivo={e.motivo} nome={l.nome} podeTirar={!l.congelado} aoTirar={recarregar} />
          ))}
        </ul>
      )}
      {reserva > 0 && (
        <p className="text-sm" aria-label={`Reserva de férias de ${l.nome}`}>
          + Reserva de férias {formatarReais(reserva)} ({(l.reservas ?? []).map((x) => dataCurta(x.data)).join(', ')}) ={' '}
          <span className="font-semibold">{formatarReais(aReceberDaLinha(l))} a receber</span>
        </p>
      )}
      {valeAdiado > 0 && (
        <p className="text-sm" aria-label={`Vale da próxima semana de ${l.nome}`}>
          + Vale {formatarReais(valeAdiado)} (desconta na próxima semana) ={' '}
          <span className="font-semibold">{formatarReais(Math.round((l.total + valeAdiado) * 100) / 100)} na semana</span>
        </p>
      )}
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
        {previstos.length > 0 && (
          <span className="rounded-full bg-borda px-3 py-1">
            {previstos.length === 1 ? '1 diária prevista' : `${previstos.length} diárias previstas`} ({previstos.map((d) => dataCurta(d.data)).join(', ')}): ainda não trabalhou
          </span>
        )}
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
            {botaoExtrato}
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
                + Extra
              </Botao>
            )}
            {botaoExtrato}
            {!l.so_reserva && (
              <Botao variante="secundario" disabled={!!naoPagar || pagando} aria-label={`Marcar ${l.nome} como pago`} onClick={() => void pagar()}>
                Pago
              </Botao>
            )}
          </>
        )}
      </div>
      {!l.congelado && naoPagar && !l.so_reserva && <p className="text-sm text-suave">Ainda não dá para pagar: {naoPagar}.</p>}
      {erro && <p role="alert" className="text-erro font-semibold">{erro}</p>}

      {editando === chaveExtra && (
        <FormExtra linha={l} semana={semana} aoVoltar={() => setEditando(null)} aoSalvar={() => { setEditando(null); recarregar() }} />
      )}
      {editando === chaveVale && (
        <FormVale linha={l} de={de} ate={ate} aoVoltar={() => setEditando(null)} aoSalvar={fechar} />
      )}
      {editando === chaveExtrato && (
        <EnvioExtratos individual pessoas={[l]} comissoes={comissoesSemana} de={de} ate={ate} aoFechar={fechar} />
      )}
      {editando === chaveDesmarcar && (
        <FormDesmarcar linha={l} semana={semana} aoVoltar={() => setEditando(null)} aoSalvar={() => { setEditando(null); recarregar() }} />
      )}

      {detalhe && (
        <ul aria-label={`Dias de ${l.nome}`} className="flex flex-col divide-y divide-borda text-sm">
          {l.dias.length === 0 && <li className="py-1 text-suave">Nenhum dia na semana.</li>}
          {l.dias.map((d) => {
            const itens: string[] = []
            if (d.diaria) itens.push(`diária ${formatarReais(d.diaria)}${!l.congelado && d.data > hoje ? ' (prevista)' : ''}`)
            if (d.ponto_pendente) itens.push('ponto pendente (fora do total)')
            else if (d.minutos || d.valor_horas) itens.push(`${formatarDuracao(d.minutos)} ${formatarReais(d.valor_horas)}`)
            if (d.comissoes) itens.push(`comissões ${formatarReais(d.comissoes)}`)
            if (d.comissoes_g) itens.push(`G ${formatarReais(d.comissoes_g)}`)
            const daSemana = valesDaLinha(l).find((v) => !v.anterior && v.data === d.data)?.valor ?? 0
            const anterior = Math.round((d.vales - daSemana) * 100) / 100
            if (daSemana) itens.push(`vale − ${formatarReais(daSemana)}`)
            if (anterior) itens.push(`vale da semana anterior − ${formatarReais(anterior)}`)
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
                    {v.descontar_em && (
                      <span className="font-semibold">
                        {v.descontar_em === semana ? ' · da semana anterior, desconta nesta' : ` · desconta na semana de ${dataCurta(v.descontar_em)}`}
                      </span>
                    )}
                  </span>
                  {editando !== `apagar|${v.id}` && (
                    <span className="flex flex-wrap gap-2">
                      {/* o que veio da semana anterior volta por lá, se ela ainda não foi paga */}
                      {!l.congelado && v.descontar_em !== semana && (
                        <Botao variante="discreto" disabled={adiando} onClick={() => void adiar(v, !v.descontar_em)}
                          aria-label={`${v.descontar_em ? 'Descontar nesta semana' : 'Descontar na próxima semana'}: vale de ${rotuloDia(v.data)}`}>
                          {v.descontar_em ? 'Descontar nesta semana' : 'Descontar na próxima semana'}
                        </Botao>
                      )}
                      <Botao variante="discreto" className="min-w-24" aria-label={`Apagar vale de ${rotuloDia(v.data)}`}
                        onClick={() => setEditando(`apagar|${v.id}`)}>Apagar</Botao>
                    </span>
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
      {!tipo && <Botao variante="voltar" className="self-start" onClick={aoVoltar}>Voltar</Botao>}
    </section>
  )
}

export default function PagamentoSemanal() {
  const atual = segundaDe(hojeSP())
  const [escolhida, setSemana] = useSemanaNoEndereco(hojeSP())
  // na Escala dá para ver semanas à frente; aqui ainda não há o que pagar
  const semana = escolhida > atual ? atual : escolhida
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
  const trabalharam = pessoas.filter((p) => !p.so_reserva)
  const aPagar = trabalharam.filter((p) => !p.congelado)
  const reservas = pessoas.reduce((t, p) => t + Math.round(reservaDaLinha(p) * 100), 0) / 100
  // vale desta semana que só desconta na próxima: é dinheiro desta semana, então soma no total dela (Thábata 29/12)
  const valesAdiados = somarValesAdiados(dados?.vales ?? [], semana)
  const aPessoas = totalSemana(pessoas)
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
      <h1 className="font-titulo font-bold text-3xl uppercase">Pagamento semanal</h1>
      <AbasPrestadores />
      <SeletorSemana semana={semana} de={somarDiasData(semana, -1)} ate={somarDiasData(semana, 5)} hoje={hojeSP()} max={atual} onTrocar={setSemana} />
      <AvisosDoAssunto assunto="pagamento" />
      <p className="text-sm text-suave">Diárias + horas + comissões + extra − vales. Domingo entra na semana seguinte. Semana paga não muda; correção entra na semana aberta.</p>

      {erro && <p role="alert" className="text-erro font-semibold">{erro}</p>}
      {!dados && !erro && <p className="text-suave">Carregando…</p>}

      {r && (
        <>
          <div className="rounded-2xl border border-borda bg-white p-4 flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="text-sm text-suave">Total da semana</p>
              <p className="text-2xl font-bold" aria-label="Total da semana">{formatarReais(Math.round((aPessoas + valesAdiados) * 100) / 100)}</p>
              {valesAdiados > 0 && (
                <p className="text-sm">
                  Pagamentos {formatarReais(aPessoas)} + vales {formatarReais(valesAdiados)} que descontam na próxima semana
                </p>
              )}
              {aPagar.length > 0 && <p className="text-sm">{aPagar.length} a pagar · {trabalharam.length - aPagar.length} pagos</p>}
              {reservas > 0 && <p className="text-sm text-suave">Fora deste total: {formatarReais(reservas)} de reserva de férias</p>}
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
                  <Botao variante="voltar" onClick={() => setConfirmarTodos(false)}>Voltar</Botao>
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
          {extratos && <EnvioExtratos pessoas={pessoas.filter((p) => !p.so_reserva || reservaDaLinha(p) > 0)} comissoes={dados.comissoes} de={r.de} ate={r.ate} aoFechar={() => setExtratos(false)} />}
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
                  comissoesSemana={dados.comissoes} vales={dados.vales.filter((v) => v.prestador_id === l.prestador_id)} banhoTosa={dados.banhoTosa}
                  editando={editando} setEditando={setEditando} recarregar={() => void carregar()} />
              ))}
            </ul>
          )}
        </>
      )}
    </main>
  )
}
