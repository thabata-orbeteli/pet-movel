import { useEffect, useState, type FormEvent } from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import { escalaDaPessoa, marcarNaoVem, type EscalaDaPessoa } from '../dados/escalaSemana'
import { salvarEscala } from '../dados/planejamento'
import { somarDias } from '../lib/planejamento'
import Botao from '../componentes/Botao'
import CampoDinheiro from '../componentes/CampoDinheiro'
import CampoWhatsApp from '../componentes/CampoWhatsApp'
import { emailValido } from '../lib/email'
import { useCarregar } from '../componentes/Carregavel'
import DiasCostume from '../componentes/DiasCostume'
import ListaBusca from '../componentes/ListaBusca'
import { listarTiposComissao } from '../dados/precos'
import {
  buscarPrestador, gravarDisponibilidade, gravarValor, listarDisponibilidade, salvarComissoes, salvarPrestador,
  type ComissaoLiberada, type Disponibilidade, type Prestador, type ValorPrestador,
} from '../dados/prestadores'
import { formatarReais } from '../lib/formatos'
import { formatarData } from '../lib/precos'
import {
  FORMAS_PAGAMENTO, FUNCOES, diasDoMes, hojeISO, mudarMes, proximaMarcacao, validarPrestador, valorComissao,
  valorVigente, type FormaPagamento, type Funcao,
} from '../lib/prestadores'

const vazio: Prestador = {
  nome: '', funcao: 'banhista', forma_pagamento: 'diaria', whatsapp: null, chave_pix: null, cnpj: null, observacoes: null, ativo: true, dias_costume: [], emite_nf: true,
}

function Erro({ erros }: { erros: string[] }) {
  if (!erros.length) return null
  return (
    <div role="alert" className="rounded-xl bg-aviso p-3">
      <ul className="list-disc pl-5">
        {erros.map((e) => <li key={e}>{e}</li>)}
      </ul>
    </div>
  )
}

// ---------------------------------------------------------------- valor com vigência
function SecaoValor({ prestadorId, forma }: { prestadorId: string; forma: FormaPagamento }) {
  const [valores, setValores] = useState<ValorPrestador[] | null>(null)
  const [erros, setErros] = useState<string[]>([])
  const [inicio, setInicio] = useState(hojeISO())
  const [valor, setValor] = useState<number | null>(null)
  const [campo, setCampo] = useState(0) // muda para limpar o campo de valor depois de gravar
  const [gravando, setGravando] = useState(false)

  const carregar = () =>
    buscarPrestador(prestadorId).then(
      (r) => setValores(r.valores),
      (e: Error) => setErros([e.message]),
    )
  useEffect(() => {
    void carregar()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [prestadorId])

  async function gravar() {
    const e: string[] = []
    if (!inicio) e.push('Informe a data em que o valor novo começa.')
    if (valor == null || valor <= 0) e.push('Informe um valor maior que zero.')
    setErros(e)
    if (e.length) return
    setGravando(true)
    try {
      await gravarValor(prestadorId, valor!, inicio)
      setValor(null)
      setCampo((c) => c + 1)
      await carregar()
    } catch (x) {
      setErros([(x as Error).message])
    } finally {
      setGravando(false)
    }
  }

  const unidade = forma === 'hora' ? 'hora' : 'diária'
  const vigente = valores ? valorVigente(valores, hojeISO()) : null

  return (
    <section className="bg-white rounded-2xl border border-borda p-4 mt-4 flex flex-col gap-3" aria-labelledby="sec-valor">
      <h2 id="sec-valor" className="text-xl font-bold">Valor</h2>
      {!valores ? <p className="text-suave">Carregando…</p> : (
        <p>
          Valor vigente:{' '}
          <strong>{vigente ? `${formatarReais(vigente.valor)} por ${unidade}` : 'nenhum valor cadastrado'}</strong>
        </p>
      )}
      {valores && valores.length > 0 && (
        <ul className="divide-y divide-borda rounded-xl border border-borda" aria-label="Histórico de valores">
          {valores.map((v) => (
            <li key={v.id} className="px-3 py-2 min-h-11 flex justify-between gap-2">
              <span>A partir de {formatarData(v.vigencia_inicio)}</span>
              <strong>{formatarReais(v.valor)}</strong>
            </li>
          ))}
        </ul>
      )}
      <div className="grid sm:grid-cols-2 gap-3">
        <label className="flex flex-col gap-1 font-semibold">
          Novo valor a partir de
          <input type="date" className="campo" value={inicio} onChange={(e) => setInicio(e.target.value)} />
        </label>
        <CampoDinheiro key={campo} rotulo={`Valor da ${unidade}`} valor={valor} onChange={setValor} />
      </div>
      <p className="text-sm text-suave">Vale a partir da data; semanas pagas não mudam.</p>
      <Erro erros={erros} />
      <Botao className="self-start" onClick={gravar} disabled={gravando}>{gravando ? 'Gravando…' : 'Gravar novo valor'}</Botao>
    </section>
  )
}

// ---------------------------------------------------------------- comissões liberadas
function SecaoComissoes({ prestadorId }: { prestadorId: string }) {
  const tipos = useCarregar(listarTiposComissao)
  const [liberadas, setLiberadas] = useState<Map<string, number | null> | null>(null)
  const [erros, setErros] = useState<string[]>([])
  const [salvo, setSalvo] = useState(false)
  const [salvando, setSalvando] = useState(false)

  useEffect(() => {
    buscarPrestador(prestadorId).then(
      (r) => setLiberadas(new Map(r.comissoes.map((c) => [c.tipo_comissao_id, c.valor]))),
      (e: Error) => setErros([e.message]),
    )
  }, [prestadorId])

  function mudar(fn: (m: Map<string, number | null>) => void) {
    setLiberadas((atual) => {
      const novo = new Map(atual)
      fn(novo)
      return novo
    })
    setSalvo(false)
  }

  async function salvar() {
    if (!liberadas) return
    setSalvando(true)
    try {
      const lista: ComissaoLiberada[] = [...liberadas].map(([tipo_comissao_id, valor]) => ({ tipo_comissao_id, valor }))
      await salvarComissoes(prestadorId, lista)
      setErros([])
      setSalvo(true)
    } catch (x) {
      setErros([(x as Error).message])
    } finally {
      setSalvando(false)
    }
  }

  // tipos inativos que a pessoa já tem continuam aparecendo, para dar para retirar
  const lista = (tipos.dados ?? []).filter((t) => t.ativo || liberadas?.has(t.id))

  return (
    <section className="bg-white rounded-2xl border border-borda p-4 mt-4 flex flex-col gap-3" aria-labelledby="sec-comissoes">
      <h2 id="sec-comissoes" className="text-xl font-bold">Comissões liberadas</h2>
      <p className="text-sm text-suave">
        Sem valor próprio, vale o valor padrão do tipo. Tosa higiênica não gera comissão.
      </p>
      {(!liberadas || !tipos.dados) && !tipos.erro && <p className="text-suave">Carregando…</p>}
      {tipos.erro && <p role="alert" className="text-erro">{tipos.erro}</p>}
      {liberadas && lista.map((t) => {
        const liberada = liberadas.has(t.id)
        const proprio = liberadas.get(t.id) ?? null
        return (
          <div key={t.id} className="rounded-xl border border-borda p-3 flex flex-col gap-2">
            <label className="flex items-center gap-2 min-h-11 font-semibold">
              <input type="checkbox" className="size-5" checked={liberada} aria-label={`Liberar ${t.nome}`}
                onChange={(e) => mudar((m) => (e.target.checked ? m.set(t.id, null) : m.delete(t.id)))} />
              {t.nome}
              <span className="font-normal text-sm text-suave">(padrão {formatarReais(t.valor)})</span>
            </label>
            {liberada && (
              <div className="flex flex-col gap-1">
                <CampoDinheiro rotulo={`Valor próprio de ${t.nome} (opcional)`} valor={proprio}
                  onChange={(v) => mudar((m) => m.set(t.id, v))} />
                <p className="text-sm text-suave">
                  Vale {formatarReais(valorComissao(proprio, t.valor))}
                  {proprio == null ? ' (padrão)' : ' (valor próprio)'}
                </p>
              </div>
            )}
          </div>
        )
      })}
      <Erro erros={erros} />
      {salvo && <p role="status" className="text-suave">Comissões salvas.</p>}
      <Botao className="self-start" onClick={salvar} disabled={salvando || !liberadas}>
        {salvando ? 'Salvando…' : 'Salvar comissões'}
      </Botao>
    </section>
  )
}

// ---------------------------------------------------------------- disponibilidade
const MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro']
const diaMes = (data: string) => `${data.slice(8, 10)}/${data.slice(5, 7)}`
const DIAS_SEMANA = ['seg', 'ter', 'qua', 'qui', 'sex', 'sáb', 'dom']

function SecaoDisponibilidade({ prestadorId }: { prestadorId: string }) {
  const hoje = hojeISO()
  const [{ ano, mes }, setMes] = useState(() => ({ ano: Number(hoje.slice(0, 4)), mes: Number(hoje.slice(5, 7)) }))
  const [marcas, setMarcas] = useState<Record<string, Disponibilidade>>({})
  const [dia, setDia] = useState<string | null>(null)
  const [comentario, setComentario] = useState('')
  const [erros, setErros] = useState<string[]>([])
  const [ocupado, setOcupado] = useState(false)
  /** de onde a pessoa saiu ao marcar "não vem", para avisar e poder desfazer */
  const [saiu, setSaiu] = useState<EscalaDaPessoa | null>(null)

  useEffect(() => {
    let vivo = true
    listarDisponibilidade(prestadorId, ano, mes).then(
      (l) => vivo && (setMarcas(Object.fromEntries(l.map((d) => [d.data, d]))), setErros([])),
      (e: Error) => vivo && setErros([e.message]),
    )
    return () => {
      vivo = false
    }
  }, [prestadorId, ano, mes])

  function irPara(delta: number) {
    setMes(mudarMes(ano, mes, delta))
    setDia(null)
    setSaiu(null)
    setMarcas({})
  }

  async function gravar(data: string, vem: boolean | null, texto: string) {
    setOcupado(true)
    try {
      const c = texto.trim() || null
      if (vem === false && marcas[data]?.vem !== false && data >= hoje) {
        // o mesmo "Não vem" da Escala da semana: a pessoa sai da van e a diária prevista sai junto
        const [lugar] = await escalaDaPessoa(prestadorId, data, data)
        await marcarNaoVem(prestadorId, data, c)
        setSaiu(lugar ?? null)
      } else {
        await gravarDisponibilidade(prestadorId, data, vem, vem === null ? null : c)
      }
      setMarcas((m) => {
        const novo = { ...m }
        if (vem === null) delete novo[data]
        else novo[data] = { data, vem, comentario: c }
        return novo
      })
      setErros([])
    } catch (x) {
      setErros([(x as Error).message])
    } finally {
      setOcupado(false)
    }
  }

  async function desfazer(lugar: EscalaDaPessoa) {
    setOcupado(true)
    try {
      await gravarDisponibilidade(prestadorId, lugar.data, null, null)
      setMarcas((m) => { const novo = { ...m }; delete novo[lugar.data]; return novo })
      await salvarEscala(lugar.data, lugar.vanId, lugar.papel, prestadorId)
      setSaiu(null)
      setErros([])
    } catch (x) {
      setErros([(x as Error).message])
    } finally {
      setOcupado(false)
    }
  }

  async function alternar(data: string) {
    if (saiu && saiu.data !== data) setSaiu(null)
    const atual = marcas[data]?.vem ?? null
    const proxima = proximaMarcacao(atual)
    setDia(data)
    setComentario(proxima === null ? '' : marcas[data]?.comentario ?? '')
    await gravar(data, proxima, marcas[data]?.comentario ?? '')
  }

  const rotuloMarca = (v: boolean | null) => (v === null ? 'sem marcação' : v ? 'vem' : 'não vem')
  const marcaDia = dia ? marcas[dia]?.vem ?? null : null

  return (
    <section className="bg-white rounded-2xl border border-borda p-4 mt-4 flex flex-col gap-3" aria-labelledby="sec-disp">
      <h2 id="sec-disp" className="text-xl font-bold">Disponibilidade</h2>
      <p className="text-sm text-suave">
        Toque no dia: <strong>vem</strong>, <strong>não vem</strong> ou sem marcação. Quem não vem sai da escala
        da van naquele dia, e a diária sai junto. Dia que já passou se corrige na Agenda.
      </p>
      <div className="flex items-center justify-between gap-2">
        <Botao variante="secundario" aria-label="Mês anterior" onClick={() => irPara(-1)}>‹</Botao>
        <h3 className="text-xl font-bold capitalize" aria-live="polite">{MESES[mes - 1]} de {ano}</h3>
        <Botao variante="secundario" aria-label="Próximo mês" onClick={() => irPara(1)}>›</Botao>
      </div>
      <div role="grid" aria-label="Calendário do mês" className="grid gap-1">
        <div role="row" className="grid grid-cols-7 gap-1 text-center text-sm font-semibold text-suave">
          {DIAS_SEMANA.map((d) => <span key={d} role="columnheader">{d}</span>)}
        </div>
        {diasDoMes(ano, mes).map((semana, i) => (
          <div role="row" key={i} className="grid grid-cols-7 gap-1">
            {semana.map((data, j) => {
              if (!data) return <span key={j} role="gridcell" />
              const vem = marcas[data]?.vem ?? null
              const cor = vem === null ? 'bg-white' : vem ? 'bg-verde-fundo border-verde' : 'bg-erro-fundo border-erro'
              return (
                <span key={data} role="gridcell">
                  <button
                    type="button"
                    disabled={ocupado}
                    aria-label={`Dia ${Number(data.slice(8))}: ${rotuloMarca(vem)}`}
                    aria-pressed={dia === data}
                    onClick={() => alternar(data)}
                    className={`min-h-11 w-full rounded-xl border-2 border-borda px-0 font-semibold text-escuro flex flex-col items-center justify-center leading-tight ${cor} ${dia === data ? 'outline-2 outline-amarelo' : ''} ${data === hoje ? 'underline' : ''}`}
                  >
                    {Number(data.slice(8))}
                    <span className="text-[11px] font-normal" aria-hidden="true">{vem === null ? '' : vem ? 'vem' : 'não vem'}</span>
                  </button>
                </span>
              )
            })}
          </div>
        ))}
      </div>
      {dia && (
        <div className="rounded-xl border border-borda p-3 flex flex-col gap-2">
          <p className="font-semibold">Dia {dia.slice(8)}/{dia.slice(5, 7)}: {rotuloMarca(marcaDia)}</p>
          {marcaDia === null ? (
            <p className="text-sm text-suave">Marque “vem” ou “não vem” para poder escrever um comentário.</p>
          ) : (
            <>
              <label className="flex flex-col gap-1 font-semibold">
                Comentário do dia
                <input className="campo" value={comentario} placeholder="consulta, viagem, só de manhã…"
                  onChange={(e) => setComentario(e.target.value)} />
              </label>
              <Botao variante="secundario" className="self-start" disabled={ocupado}
                onClick={() => gravar(dia, marcaDia, comentario)}>
                Salvar comentário
              </Botao>
            </>
          )}
        </div>
      )}
      {saiu && (
        <div role="status" className="rounded-xl bg-aviso p-3 flex flex-wrap items-center justify-between gap-2">
          <span>Saiu da escala da {saiu.van} em {diaMes(saiu.data)}. Falta pôr {saiu.papel === 'motorista' ? 'um motorista' : 'alguém do banho'} no lugar.</span>
          <span className="flex flex-wrap items-center gap-3">
            <Link className="underline font-semibold min-h-11 inline-flex items-center" to={`/admin/prestadores/escala?dia=${saiu.data}`}>Abrir a escala</Link>
            <Botao variante="secundario" disabled={ocupado} onClick={() => void desfazer(saiu)}>Desfazer</Botao>
          </span>
        </div>
      )}
      <Erro erros={erros} />
    </section>
  )
}

// ---------------------------------------------------------------- tela
export default function PrestadorEditar() {
  const { id } = useParams()
  const navegar = useNavigate()
  const [p, setP] = useState<Prestador>(vazio)
  const [carregando, setCarregando] = useState(!!id)
  const [erros, setErros] = useState<string[]>([])
  const [salvando, setSalvando] = useState(false)
  const [salvo, setSalvo] = useState(false)
  const [semCustoAntes, setSemCustoAntes] = useState(false)
  const [ativoAntes, setAtivoAntes] = useState(true)
  /** ao desativar: os dias (de amanhã em diante) que ficaram sem a pessoa */
  const [saiuDaEscala, setSaiuDaEscala] = useState<EscalaDaPessoa[]>([])

  useEffect(() => {
    if (!id) return
    buscarPrestador(id).then(
      (r) => {
        setP(r.prestador)
        setSemCustoAntes(!!r.prestador.sem_custo)
        setAtivoAntes(r.prestador.ativo)
        setCarregando(false)
      },
      (e: Error) => {
        setErros([e.message])
        setCarregando(false)
      },
    )
  }, [id])

  const muda = <K extends keyof Prestador>(campo: K) => (v: Prestador[K]) => {
    setP((x) => ({ ...x, [campo]: v }))
    setSalvo(false)
  }

  async function enviar(e: FormEvent) {
    e.preventDefault()
    const encontrados = validarPrestador({
      nome: p.nome, funcao: p.funcao, forma_pagamento: p.forma_pagamento, whatsapp: p.whatsapp ?? '', cnpj: p.cnpj,
    })
    if (p.email && !emailValido(p.email)) encontrados.push('E-mail inválido.')
    setErros(encontrados)
    if (encontrados.length) return
    setSalvando(true)
    try {
      // o banco tira a pessoa da escala de amanhã em diante; aqui só lemos antes, para dizer o que ficou faltando
      const futuros = id && ativoAntes && !p.ativo ? await escalaDaPessoa(id, somarDias(hojeISO(), 1)) : []
      const novoId = await salvarPrestador({ ...p, nome: p.nome.trim(), cnpj: p.cnpj?.replace(/\D/g, '') || null }, id)
      setSalvo(true)
      setAtivoAntes(p.ativo)
      setSaiuDaEscala(futuros)
      if (!id) navegar(`/admin/prestadores/${novoId}`, { replace: true })
    } catch (x) {
      setErros([(x as Error).message])
    } finally {
      setSalvando(false)
    }
  }

  if (carregando) return <p className="p-6 text-suave">Carregando…</p>

  return (
    <main className="p-4 sm:p-6 max-w-3xl w-full mx-auto">
      <div className="flex items-center gap-2 mb-4">
        <Link to="/admin/prestadores" aria-label="Voltar para prestadores" className="min-h-11 min-w-11 inline-flex items-center justify-center rounded-xl border border-borda bg-white text-escuro no-underline">
          ‹
        </Link>
        <h1 className="font-titulo font-bold text-3xl uppercase">{id ? p.nome || 'Prestador' : 'Novo prestador'}</h1>
      </div>

      <form onSubmit={enviar} className="flex flex-col gap-4">
        <section className="bg-white rounded-2xl border border-borda p-4 flex flex-col gap-3">
          <h2 className="text-xl font-bold">Cadastro</h2>
          <label className="flex flex-col gap-1 font-semibold">
            Nome
            <input className="campo" value={p.nome} onChange={(e) => muda('nome')(e.target.value)} />
          </label>
          <ListaBusca
            rotulo="Função"
            obrigatorio
            opcoes={FUNCOES.map((f) => ({ valor: f.valor, rotulo: f.rotulo }))}
            valor={p.funcao}
            onChange={(v) => muda('funcao')((v ?? 'banhista') as Funcao)}
            placeholder="Banhista, tosador ou motorista"
          />
          <ListaBusca
            rotulo="Forma de pagamento"
            opcoes={FORMAS_PAGAMENTO}
            valor={p.forma_pagamento}
            onChange={(v) => { if (v) muda('forma_pagamento')(v as typeof p.forma_pagamento) }}
            obrigatorio
          />
          <div className="flex flex-col gap-1">
            <p className="font-semibold">Dias de costume</p>
            <DiasCostume rotulo="Dias de costume" dias={p.dias_costume ?? []} onTrocar={muda('dias_costume')} />
            <span className="text-sm text-suave">Dias em que costuma vir. Entra sozinho na <Link to="/admin/prestadores/escala">Escala da semana</Link>, na van em que trabalhou por último. Nenhum dia: só quando você chama.</span>
          </div>
          <CampoWhatsApp valor={p.whatsapp} onChange={muda('whatsapp')} />
          <label className="flex flex-col gap-1 font-semibold">
            E-mail (opcional)
            <input className="campo" type="email" inputMode="email" autoComplete="off" value={p.email ?? ''}
              onChange={(e) => muda('email')(e.target.value.trim() || null)} />
          </label>
          <label className="flex flex-col gap-1 font-semibold">
            Chave Pix
            <input className="campo" value={p.chave_pix ?? ''} onChange={(e) => muda('chave_pix')(e.target.value || null)} />
          </label>
          <label className="flex flex-col gap-1 font-semibold">
            CNPJ (MEI)
            <input className="campo" value={p.cnpj ?? ''} inputMode="numeric" placeholder="00.000.000/0000-00"
              onChange={(e) => muda('cnpj')(e.target.value || null)} />
            <span className="text-sm font-normal text-suave">Opcional. Pix para este CNPJ no extrato vira pagamento do prestador.</span>
          </label>
          <fieldset className="flex flex-col gap-1">
            <legend className="font-semibold">Emite nota fiscal?</legend>
            <div className="flex gap-4">
              {([['Sim', true], ['Não', false]] as const).map(([t, v]) => (
                <label key={t} className="flex items-center gap-2 min-h-11">
                  <input type="radio" name="emite_nf" className="size-5" checked={(p.emite_nf ?? true) === v} onChange={() => muda('emite_nf')(v)} />{t}
                </label>
              ))}
            </div>
            <span className="text-sm text-suave">Não: sai da Nota do mês e da lista do contador, e é pago com o dinheiro retirado para prestadores sem NF (Retirada dos sócios).</span>
          </fieldset>
          <label className="flex flex-col gap-1 font-semibold">
            Observações
            <textarea className="campo py-2" rows={2} value={p.observacoes ?? ''}
              onChange={(e) => muda('observacoes')(e.target.value || null)} />
          </label>
          <p className="text-sm text-suave">WhatsApp, e-mail, chave Pix, CNPJ e observações só o administrador vê.</p>
          <label className="flex items-center gap-2 min-h-11">
            <input type="checkbox" className="size-5" checked={p.ativo} onChange={(e) => muda('ativo')(e.target.checked)} />
            Prestador ativo
          </label>
          {/* Thábata 16/12: o dono agora se marca em Acessos ("Pode trabalhar na van como"); aqui só desmarca quem já tinha */}
          {semCustoAntes && <label className="flex items-start gap-2 min-h-11">
            <input type="checkbox" className="size-5 mt-0.5" checked={!!p.sem_custo} onChange={(e) => muda('sem_custo')(e.target.checked)} />
            <span>
              Dono da empresa, sem custo
              <span className="block text-sm text-suave">Entra na escala, mas não gera diária, comissão, vale nem pagamento semanal.</span>
            </span>
          </label>}
        </section>

        <Erro erros={erros} />
        {salvo && id && <p role="status" className="text-suave">Cadastro salvo.</p>}
        {salvo && saiuDaEscala.length > 0 && (
          <div role="status" className="rounded-xl bg-aviso p-3 flex flex-col gap-1">
            <p className="font-semibold">{p.nome} saiu da escala de amanhã em diante. Ficou faltando alguém em:</p>
            <ul className="list-disc pl-5">
              {[...new Set(saiuDaEscala.map((e) => e.van))].map((van) => (
                <li key={van}>{van}: {saiuDaEscala.filter((e) => e.van === van).map((e) => diaMes(e.data)).join(', ')}</li>
              ))}
            </ul>
            <Link className="underline font-semibold min-h-11 inline-flex items-center self-start" to={`/admin/prestadores/escala?dia=${saiuDaEscala[0].data}`}>Abrir a escala</Link>
          </div>
        )}
        <div className="flex justify-end gap-2">
          <Link to="/admin/prestadores" className="botao-voltar no-underline">Cancelar</Link>
          <Botao type="submit" disabled={salvando}>{salvando ? 'Salvando…' : 'Salvar prestador'}</Botao>
        </div>
      </form>

      {id ? (
        <>
          {!p.sem_custo && <SecaoValor prestadorId={id} forma={p.forma_pagamento} />}
          {!p.sem_custo && p.funcao !== 'motorista' && <SecaoComissoes prestadorId={id} />}
          <SecaoDisponibilidade prestadorId={id} />
        </>
      ) : (
        <p className="mt-4 text-suave">Salve o cadastro para informar o valor, as comissões e a disponibilidade.</p>
      )}
    </main>
  )
}
