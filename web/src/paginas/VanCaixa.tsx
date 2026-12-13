import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useSearchParams } from 'react-router'
import { useSessao } from '../auth/sessao'
import { useHoje } from '../lib/useHoje'
import CampoDinheiro from '../componentes/CampoDinheiro'
import FotoCupom from '../componentes/FotoCupom'
import ListaBusca from '../componentes/ListaBusca'
import NaoAceitas from '../componentes/NaoAceitas'
import { assinarCaixa, carregarCaixa, saldoEmAberto, type DadosCaixa, type GastoSemCupom } from '../dados/caixa'
import {
  FUNCOES_CAIXA, SUPRIMENTO, aberturaPendente, ehEntrada, movimentosPendentes, reduzirFoto, saldo, type PendenteCaixa,
} from '../lib/caixa'
import { filaDaVan, type Acao } from '../lib/fila'
import { formatarReais } from '../lib/formatos'
import type { CaixaVan } from '../lib/caixa'
import { horaCurta } from '../lib/van'
import { oResponsavel, OResponsavel, aoResponsavel } from '../lib/empresa'

const BOTAO = 'min-h-11 px-4 inline-flex items-center justify-center rounded-lg font-bold'
type Form = 'gasto' | 'recebi' | 'vale' | null
/** R54: a van lança vale de até R$ 100 (o banco também recusa acima disso) */
const VALE_MAXIMO_VAN = 100

export default function VanCaixa() {
  const { usuario } = useSessao()
  const vanId = usuario?.van_id ?? null
  const data = useHoje()
  const [busca] = useSearchParams()
  const [dados, setDados] = useState<DadosCaixa | null>(null)
  const [erro, setErro] = useState<string | null>(null)
  const [pendentes, setPendentes] = useState<Acao[]>([])
  const [form, setForm] = useState<Form>(busca.get('recebi') ? 'recebi' : null)
  const [mensagem, setMensagem] = useState<string | null>(null)

  // formulário
  const [valor, setValor] = useState<number | null>(null)
  const [categoria, setCategoria] = useState<string | null>(null)
  const [foto, setFoto] = useState<Blob | null>(null)
  const [semFoto, setSemFoto] = useState(false)
  const refFoto = useRef<HTMLInputElement>(null)
  const [cliente, setCliente] = useState<string | null>(null)
  const [de, setDe] = useState<'avulso' | 'fatura'>('avulso')
  const [pessoa, setPessoa] = useState<string | null>(null)
  const atendimentoRecebi = busca.get('recebi')

  const carregar = useCallback(async () => {
    if (!vanId) return
    try {
      setDados(await carregarCaixa(vanId, data))
      setErro(null)
    } catch (e) {
      setErro((e as Error).message)
    }
  }, [vanId, data])

  useEffect(() => {
    void carregar()
    if (!vanId) return
    return assinarCaixa(vanId, () => void carregar())
  }, [carregar, vanId])

  useEffect(() => {
    const fila = filaDaVan()
    if (!fila) return
    const parar = fila.aoMudar(setPendentes)
    // respostas que a equipe precisa ver (valor diferente, caixa fechado…) ficam no topo do app (RespostasVan)
    const pararEntregas = fila.aoEntregar(() => void carregar())
    void fila.listar().then(setPendentes)
    const desligar = fila.ligar()
    return () => { parar(); pararEntregas(); desligar() }
  }, [carregar])

  // pré-escolhe o cliente quando vem do "Recebi" da lista do dia
  const clienteSugerido = atendimentoRecebi ? dados?.clienteDoAtendimento[atendimentoRecebi] ?? null : null
  const clienteEscolhido = cliente ?? clienteSugerido

  // "fatura do mês": mostra o valor em aberto do cliente (só o total; a van digita o que recebeu)
  const [emAberto, setEmAberto] = useState<{ cliente: string; valor: number | null } | 'sem_sinal' | null>(null)
  useEffect(() => {
    setEmAberto(null)
    if (form !== 'recebi' || de !== 'fatura' || !clienteEscolhido) return
    let vivo = true
    saldoEmAberto(clienteEscolhido).then(
      (valor) => { if (vivo) setEmAberto({ cliente: clienteEscolhido, valor }) },
      () => { if (vivo) setEmAberto('sem_sinal') },
    )
    return () => { vivo = false }
  }, [form, de, clienteEscolhido])

  const pendCaixa: PendenteCaixa[] = useMemo(
    () => pendentes.filter((p) => FUNCOES_CAIXA.includes(p.funcao) && p.situacao === 'a_enviar'),
    [pendentes],
  )

  const nome = useCallback((lista: { id: string; nome: string }[] | undefined, id: unknown) =>
    lista?.find((x) => x.id === id)?.nome ?? '', [])

  /** U46: gastos com foto anexada ainda na fila */
  const cupomAEnviar = useMemo(
    () => new Set(pendCaixa.filter((p) => p.funcao === 'anexar_foto_gasto').map((p) => String(p.args.p_movimento))),
    [pendCaixa],
  )

  const movimentos = useMemo(() => [
    ...(dados?.movimentos ?? []).filter((m) => !pendCaixa.some((p) => p.id === m.id))
      .map((m) => (cupomAEnviar.has(m.id) ? { ...m, descricao: `${m.descricao} · foto do cupom a enviar` } : m)),
    ...movimentosPendentes(pendCaixa, (p) =>
      p.funcao === 'registrar_gasto' ? [nome(dados?.categorias, p.args.p_categoria) || 'Gasto', p.args.p_foto ? 'foto do cupom' : null].filter(Boolean).join(' · ')
        : p.funcao === 'registrar_recebimento' ? `Recebi · ${p.args.p_de === 'fatura' ? 'fatura' : 'pagamento do dia'} · ${nome(dados?.clientes, p.args.p_cliente)}`
          : p.funcao === 'registrar_dinheiro_carlos' ? [SUPRIMENTO, p.args.p_descricao].filter(Boolean).join(' · ')
            : `Vale · ${nome(dados?.equipe, p.args.p_prestador)} · desconta no sábado`),
  ].sort((a, b) => a.hora.localeCompare(b.hora)), [dados, pendCaixa, nome, cupomAEnviar])

  if (!vanId) return <main className="p-4"><p>Este login não está ligado a uma van. Fale com {oResponsavel()}.</p></main>

  const abertura = dados?.caixa ? dados.caixa.saldo_inicial : aberturaPendente(pendCaixa)
  const aberto = abertura !== null
  const fechado = !!dados?.caixa?.fechado_em
  const atual = saldo(abertura ?? 0, movimentos)
  const reforco = movimentos.filter((m) => m.tipo === 'dinheiro_carlos' && !m.aposFechamento).reduce((s, m) => s + m.valor, 0)

  async function enfileirar(funcao: string, montar: (id: string, hora: string) => Record<string, unknown>) {
    const fila = filaDaVan()
    if (!fila) { setErro('Não foi possível guardar neste celular.'); return false }
    try {
      await fila.adicionar(funcao, montar)
      void fila.processar()
      return true
    } catch {
      setErro('Não foi possível guardar neste celular. Tente de novo.')
      return false
    }
  }

  function limpar() {
    setForm(null); setValor(null); setCategoria(null); setFoto(null); setSemFoto(false); setCliente(null); setPessoa(null); setDe('avulso')
  }

  async function salvar(guardarSemFoto = false) {
    if (!valor || valor <= 0) { setErro('Digite o valor.'); return }
    setErro(null)
    setMensagem(null)
    let certo = false
    if (form === 'gasto') {
      if (!categoria) { setErro('Escolha a categoria.'); return }
      if (!foto && !guardarSemFoto) { setSemFoto(true); return }   // U45: foto opcional, mas perguntada
      let reduzida: Blob | null = null
      if (foto) {
        try { reduzida = await reduzirFoto(foto) } catch { setErro('Não foi possível ler a foto. Tire outra.'); return }
      }
      const empresa = usuario?.empresa_id
      certo = await enfileirar('registrar_gasto', (id, hora) => ({
        p_id: id, p_valor: valor, p_categoria: categoria, p_hora_celular: hora,
        ...(reduzida && empresa ? { p_foto: `${empresa}/${vanId}/${id}.jpg`, _foto: reduzida } : {}),
      }))
    } else if (form === 'recebi') {
      const cliente = clienteEscolhido
      if (!cliente) { setErro('Escolha o cliente.'); return }
      const atendimento = de === 'avulso' && atendimentoRecebi ? atendimentoRecebi : null
      certo = await enfileirar('registrar_recebimento', (id, hora) => ({
        p_id: id, p_cliente: cliente, p_valor: valor, p_de: de, p_hora_celular: hora,
        ...(atendimento ? { p_atendimento: atendimento } : {}),
      }))
    } else if (form === 'vale') {
      if (!pessoa) { setErro('Escolha a pessoa.'); return }
      if (valor > VALE_MAXIMO_VAN) { setErro(`A van lança até R$ 100 de vale por pessoa no dia; acima disso, peça ${aoResponsavel()}.`); return }
      certo = await enfileirar('registrar_vale', (id, hora) => ({ p_id: id, p_prestador: pessoa, p_valor: valor, p_hora_celular: hora }))
    }
    if (certo) limpar()
  }

  return (
    <main className="p-4 flex flex-col gap-3 max-w-xl w-full mx-auto">
      <h1 className="font-titulo font-bold text-2xl uppercase">Caixa da van</h1>

      {erro && <p role="alert" className="text-erro font-bold">{erro}</p>}
      {mensagem && <p role="status" className="rounded-lg bg-aviso p-3 font-bold">{mensagem}</p>}
      <NaoAceitas acoes={pendentes} funcoes={FUNCOES_CAIXA} />
      {dados?.semSinal && <p role="status" aria-label="Sem sinal" className="rounded-lg bg-aviso p-3 text-sm font-bold">Sem sinal · mostrando o caixa guardado no celular</p>}

      {dados && !aberto && (
        <section aria-label="Abrir o caixa" className="rounded-xl border border-borda bg-white p-4 flex flex-col gap-3">
          <p>O caixa começa com o que sobrou no caixa anterior desta van.</p>
          <button type="button" className={`${BOTAO} bg-amarelo`}
            onClick={() => void enfileirar('abrir_caixa', (_id, hora) => ({ p_saldo_inicial: 0, p_hora_celular: hora }))}>
            Abrir o caixa
          </button>
        </section>
      )}

      {aberto && (
        <>
          <section aria-label="Saldo" className="rounded-xl bg-escuro text-white p-4">
            <p className="text-sm">Dinheiro na van agora</p>
            <p className="font-titulo font-bold text-4xl text-amarelo">{formatarReais(atual)}</p>
            {dados?.caixa
              ? <p className="text-sm">Sobrou do dia anterior: {formatarReais(abertura ?? 0)} · {SUPRIMENTO.toLowerCase()}: {formatarReais(reforco)}</p>
              : <p className="text-sm">Sem o que sobrou do dia anterior: aparece quando tiver sinal</p>}
            {fechado && <p className="text-sm font-bold mt-1">Caixa fechado.</p>}
          </section>

          {!fechado && !form && (
            <div className="grid grid-cols-3 gap-2">
              <button type="button" className={`${BOTAO} min-h-14 bg-white border-2 border-escuro`} onClick={() => setForm('gasto')}>− Gastei</button>
              <button type="button" className={`${BOTAO} min-h-14 bg-amarelo`} onClick={() => setForm('recebi')}>+ Recebi</button>
              <button type="button" className={`${BOTAO} min-h-14 bg-white border-2 border-escuro`} onClick={() => setForm('vale')}>Vale</button>
            </div>
          )}

          {form && (
            <section aria-label={form === 'gasto' ? 'Gastei' : form === 'recebi' ? 'Recebi' : 'Vale'}
              className="rounded-xl border-2 border-amarelo bg-white p-4 flex flex-col gap-3">
              {form === 'gasto' && (
                <>
                  <ListaBusca rotulo="Categoria" opcoes={(dados?.categorias ?? []).map((c) => ({ valor: c.id, rotulo: c.nome }))}
                    valor={categoria} onChange={setCategoria} />
                  <FotoCupom foto={foto} refInput={refFoto} onChange={(f) => { setFoto(f); setSemFoto(false) }} />
                </>
              )}
              {form === 'recebi' && (
                <>
                  <ListaBusca rotulo="Cliente" opcoes={(dados?.clientes ?? []).map((c) => ({ valor: c.id, rotulo: c.nome }))}
                    valor={clienteEscolhido} onChange={setCliente} />
                  <fieldset className="flex gap-4">
                    <legend className="font-semibold">É pagamento de</legend>
                    <label className="min-h-11 flex items-center gap-2"><input type="radio" name="de" checked={de === 'avulso'} onChange={() => setDe('avulso')} /> hoje</label>
                    <label className="min-h-11 flex items-center gap-2"><input type="radio" name="de" checked={de === 'fatura'} onChange={() => setDe('fatura')} /> fatura do mês</label>
                  </fieldset>
                  {de === 'fatura' && clienteEscolhido && (
                    <p role="status" aria-label="Em aberto" className="rounded-lg bg-fundo p-3">
                      {emAberto === null ? 'Vendo o valor em aberto…'
                        : emAberto === 'sem_sinal' ? `Sem sinal: não deu para ver o valor em aberto. Pode guardar; ${oResponsavel()} confere.`
                        : emAberto.valor === null ? `Sem valor em aberto para mostrar. Pode guardar; ${oResponsavel()} confere.`
                        : <>Em aberto: <strong>{formatarReais(emAberto.valor)}</strong>{emAberto.valor < 0 ? ' (crédito do cliente)' : ''}</>}
                    </p>
                  )}
                </>
              )}
              {form === 'vale' && (
                <>
                  <ListaBusca rotulo="Pessoa" valor={pessoa} onChange={setPessoa}
                    opcoes={(dados?.equipe ?? []).filter((c) => !dados?.escalados || dados.escalados.includes(c.id))
                      .map((c) => ({ valor: c.id, rotulo: c.nome }))} />
                  <p className="text-suave">Só quem está na escala da van hoje, até R$ 100. Acima disso, {oResponsavel()} lança.</p>
                </>
              )}
              <CampoDinheiro rotulo={form === 'recebi' ? 'Valor recebido' : 'Valor'} valor={valor} onChange={setValor} />
              {form === 'gasto' && semFoto && !foto ? (
                <div role="group" aria-label="Sem foto do cupom" className="rounded-lg bg-aviso p-3 flex flex-col gap-2">
                  <p className="font-bold">Sem foto do cupom. Guardar assim mesmo?</p>
                  <div className="flex gap-2">
                    <button type="button" className={`${BOTAO} flex-1 bg-amarelo`} onClick={() => refFoto.current?.click()}>Tirar foto</button>
                    <button type="button" className={`${BOTAO} flex-1 border border-escuro bg-white`} onClick={() => void salvar(true)}>Guardar sem foto</button>
                  </div>
                </div>
              ) : (
              <div className="flex gap-2">
                <button type="button" className={`${BOTAO} flex-1 bg-amarelo`} onClick={() => void salvar()}>Guardar</button>
                <button type="button" className={`${BOTAO} border border-escuro`} onClick={limpar}>Voltar</button>
              </div>
              )}
            </section>
          )}

          <ul aria-label="Movimentos de hoje" className="flex flex-col gap-2">
            {movimentos.map((m) => (
              <li key={m.id} className="rounded-xl border border-borda bg-white p-3 flex items-center justify-between gap-2">
                <div>
                  <p className="font-semibold">{m.descricao}</p>
                  <p className="text-sm text-suave">{horaCurta(m.hora)}{m.aEnviar ? ' · a enviar' : ''}{m.aposFechamento ? ' · depois do fechamento' : ''}</p>
                </div>
                <span className={`font-bold whitespace-nowrap ${ehEntrada(m.tipo) ? '' : 'text-erro'}`}>
                  {ehEntrada(m.tipo) ? '+' : '−'} {formatarReais(m.valor)}
                </span>
              </li>
            ))}
            {movimentos.length === 0 && <li className="text-suave">Nenhum movimento hoje.</li>}
          </ul>
          <ConferiOCaixa atual={atual} caixa={dados?.caixa ?? null} pendentes={pendCaixa} fechado={fechado}
            enviar={(contado) => enfileirar('conferir_caixa_van', (id, hora) => ({ p_id: id, p_contado: contado, p_hora_celular: hora }))} />
        </>
      )}

      {dados && usuario?.empresa_id && (
        <GastosSemCupom gastos={dados.semCupom ?? []} aEnviar={cupomAEnviar}
          enviar={(movimento, foto) => enfileirar('anexar_foto_gasto', (id, hora) => ({
            p_id: id, p_movimento: movimento, p_foto: `${usuario?.empresa_id}/${vanId}/${id}.jpg`, _foto: foto, p_hora_celular: hora,
          }))} />
      )}
    </main>
  )
}

const diaCurto = (iso: string) =>
  new Date(iso).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit', timeZone: 'America/Sao_Paulo' })

/**
 * U46: gasto sem foto dos últimos 7 dias ganha "Anexar cupom". Só a foto: valor e categoria não mudam.
 * Vai pela fila (a foto sobe antes, como no "Gastei"); vale mesmo com o caixa fechado.
 */
function GastosSemCupom({ gastos, aEnviar, enviar }: {
  gastos: GastoSemCupom[]; aEnviar: Set<string>; enviar: (movimento: string, foto: Blob) => Promise<boolean>
}) {
  const [aberto, setAberto] = useState<string | null>(null)
  const [foto, setFoto] = useState<Blob | null>(null)
  const [erro, setErro] = useState<string | null>(null)
  if (gastos.length === 0) return null

  function fechar() { setAberto(null); setFoto(null); setErro(null) }

  async function guardar(movimento: string) {
    if (!foto) { setErro('Tire a foto do cupom.'); return }
    let reduzida: Blob
    try { reduzida = await reduzirFoto(foto) } catch { setErro('Não foi possível ler a foto. Tire outra.'); return }
    if (await enviar(movimento, reduzida)) fechar()
  }

  return (
    <section aria-label="Gastos sem cupom" className="rounded-xl border border-borda bg-white p-4 flex flex-col gap-3">
      <h2 className="font-titulo font-bold text-xl uppercase">Gastos sem cupom</h2>
      <p className="text-sm text-suave">Últimos 7 dias. Achou o cupom? Anexe a foto.</p>
      <ul className="flex flex-col gap-2">
        {gastos.map((g) => (
          <li key={g.id} aria-label={`Gasto ${g.descricao}`} className="rounded-lg border border-borda p-3 flex flex-col gap-2">
            <div className="flex items-center justify-between gap-2">
              <div>
                <p className="font-semibold">{g.descricao}</p>
                <p className="text-sm text-suave">{diaCurto(g.hora)} às {horaCurta(g.hora)}</p>
              </div>
              <span className="font-bold whitespace-nowrap text-erro">− {formatarReais(g.valor)}</span>
            </div>
            {aEnviar.has(g.id) ? (
              <p role="status" className="text-sm font-semibold">Foto do cupom a enviar</p>
            ) : aberto === g.id ? (
              <>
                <FotoCupom foto={foto} onChange={(f) => { setFoto(f); setErro(null) }} />
                {erro && <p role="alert" className="text-erro font-bold">{erro}</p>}
                <div className="flex gap-2">
                  <button type="button" className={`${BOTAO} flex-1 bg-amarelo`} onClick={() => void guardar(g.id)}>Guardar foto</button>
                  <button type="button" className={`${BOTAO} border border-escuro`} onClick={fechar}>Voltar</button>
                </div>
              </>
            ) : (
              <button type="button" className={`${BOTAO} min-h-14 w-full bg-white border-2 border-escuro`}
                onClick={() => { setAberto(g.id); setFoto(null); setErro(null) }}>
                📷 Anexar cupom
              </button>
            )}
          </li>
        ))}
      </ul>
    </section>
  )
}

/**
 * U17: no fim do dia a equipe conta o dinheiro e confirma. "Bate" manda o saldo mostrado; "Não bate" pede o valor
 * contado. O banco compara com o saldo calculado e, se não bater, avisa o Carlos. Pode conferir de novo (vale a última).
 */
function ConferiOCaixa({ atual, caixa, pendentes, fechado, enviar }: {
  atual: number; caixa: CaixaVan | null; pendentes: PendenteCaixa[]; fechado: boolean; enviar: (contado: number) => Promise<boolean>
}) {
  const [etapa, setEtapa] = useState<'fechado' | 'perguntar' | 'lancamentos' | 'contar'>('fechado')
  const [contado, setContado] = useState<number | null>(null)
  const [erro, setErro] = useState<string | null>(null)
  const aEnviar = pendentes.some((p) => p.funcao === 'conferir_caixa_van')

  async function mandar(valor: number) {
    setErro(null)
    if (await enviar(valor)) { setEtapa('fechado'); setContado(null) }
  }

  let situacao: string | null = null
  if (aEnviar) situacao = 'Conferência a enviar'
  else if (caixa?.equipe_conferiu_em && caixa.equipe_contado != null && caixa.equipe_saldo_calculado != null) {
    const dif = caixa.equipe_contado - caixa.equipe_saldo_calculado
    situacao = Math.abs(dif) < 0.005
      ? `Equipe conferiu às ${horaCurta(caixa.equipe_conferiu_em)}: bateu${fechado ? '. Caixa fechado.' : ''}`
      : `Equipe conferiu às ${horaCurta(caixa.equipe_conferiu_em)}: contou ${formatarReais(caixa.equipe_contado)} (${dif > 0 ? 'sobra' : 'falta'} de ${formatarReais(Math.abs(dif))}). ${OResponsavel()} foi avisado${fechado ? '.' : ' e vai revisar. Se achar o lançamento que faltava, lance e confira de novo.'}`
  }

  return (
    <section aria-label="Conferi o caixa" className="rounded-xl border border-borda bg-white p-4 flex flex-col gap-3">
      {situacao && <p role="status" className="font-semibold">{situacao}</p>}
      {!situacao && !fechado && etapa === 'fechado' && (
        <p className="text-sm text-suave">No fim do dia, conte o dinheiro. Se bater, o caixa fecha sozinho.</p>
      )}
      {etapa === 'fechado' && !fechado && (
        <button type="button" className={`${BOTAO} min-h-14 bg-white border-2 border-escuro`} onClick={() => setEtapa('perguntar')}>
          Conferi o caixa
        </button>
      )}
      {etapa === 'perguntar' && (
        <>
          <p>Conte o dinheiro da van. O sistema calculou <strong>{formatarReais(atual)}</strong>. Bate?</p>
          <div className="grid grid-cols-2 gap-2">
            <button type="button" className={`${BOTAO} min-h-14 bg-amarelo`} onClick={() => void mandar(Math.max(0, atual))}>Bate</button>
            <button type="button" className={`${BOTAO} min-h-14 bg-white border-2 border-escuro`} onClick={() => setEtapa('lancamentos')}>Não bate</button>
          </div>
          <button type="button" className={`${BOTAO} border border-escuro`} onClick={() => setEtapa('fechado')}>Voltar</button>
        </>
      )}
      {etapa === 'lancamentos' && (
        <>
          {/* Thábata 09/12: quando não bate, quase sempre falta um lançamento */}
          <p className="font-semibold">Antes, confira se falta lançar algum gasto, vale ou recebimento de hoje. A lista do dia está aqui embaixo.</p>
          <div className="grid grid-cols-2 gap-2">
            <button type="button" className={`${BOTAO} min-h-14 bg-amarelo`} onClick={() => setEtapa('fechado')}>Falta lançamento</button>
            <button type="button" className={`${BOTAO} min-h-14 bg-white border-2 border-escuro`} onClick={() => setEtapa('contar')}>Está tudo lançado</button>
          </div>
        </>
      )}
      {etapa === 'contar' && (
        <>
          <CampoDinheiro rotulo="Quanto tem na van" valor={contado} onChange={setContado} />
          <p className="text-suave">A diferença vai para {oResponsavel()} conferir.</p>
          <div className="flex gap-2">
            <button type="button" className={`${BOTAO} flex-1 bg-amarelo`}
              onClick={() => { if (contado === null || contado < 0) { setErro('Digite quanto tem na van.'); return } void mandar(contado) }}>
              Guardar
            </button>
            <button type="button" className={`${BOTAO} border border-escuro`} onClick={() => setEtapa('perguntar')}>Voltar</button>
          </div>
        </>
      )}
      {erro && <p role="alert" className="text-erro font-bold">{erro}</p>}
    </section>
  )
}
