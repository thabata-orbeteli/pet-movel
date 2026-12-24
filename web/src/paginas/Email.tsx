import { useCallback, useEffect, useState, type FormEvent } from 'react'
import Botao from '../componentes/Botao'
import type { SugestaoEndereco } from '../componentes/CampoEnderecos'
import ContatosEmail from '../componentes/ContatosEmail'
import RespostasProntas from '../componentes/RespostasProntas'
import EscreverEmail, { rascunhoVazio, type Rascunho } from '../componentes/EscreverEmail'
import ListaBusca from '../componentes/ListaBusca'
import { BotaoIcone, Icone, type NomeIcone } from '../componentes/IconesEmail'
import {
  apagarEmails, apagarPasta, baixarAnexo, carregarContatosApp, criarPasta, lerAssinatura, lerEmail, listarEmails,
  listarContatosEmail, listarEnderecos, listarRespostasProntas, listarPastas, juntarEnviados, marcarEmails, moverEmails, renomearPasta, salvarAssinatura,
  type ContatoEmail, type EmailLido, type Filtro, type Marca, type Pasta, type RespostaPronta, type ResumoEmail,
} from '../dados/email'
import {
  blocoAssinatura, paginaHtml, sugestoesDaAgenda, quandoEmail, rascunhoEncaminhar, rascunhoResposta, salvarArquivo, seloAnexo, tamanhoArquivo,
} from '../lib/caixaEmail'
import { atualizarNaoLidas, useNaoLidas } from '../lib/naoLidas'

const INBOX: Pasta = { nome: 'INBOX', rotulo: 'Caixa de entrada', especial: 'entrada', selecionavel: true }

/**
 * E-mail da empresa (falecom, Locaweb) dentro do app, só admin: pastas, busca, ler, responder, escrever com anexos,
 * mover, apagar (vai para a Lixeira) e baixar anexos. Só texto: HTML vira texto, nada de HTML é mostrado.
 */
export default function Email() {
  const [pastas, setPastas] = useState<Pasta[]>([INBOX])
  const [pasta, setPasta] = useState<Pasta>(INBOX)
  const [busca, setBusca] = useState('')
  const [buscando, setBuscando] = useState('')
  const [filtro, setFiltro] = useState<Filtro>('todas')
  const naoLidas = useNaoLidas()       // termo que está valendo na lista
  const [lista, setLista] = useState<ResumoEmail[] | null>(null)
  const [mais, setMais] = useState(false)
  const [marcados, setMarcados] = useState<number[]>([])
  const [erro, setErro] = useState<string | null>(null)
  const [aviso, setAviso] = useState<string | null>(null)
  const [carregando, setCarregando] = useState(false)
  const [aberta, setAberta] = useState<EmailLido | null>(null)
  const [abrindo, setAbrindo] = useState<number | null>(null)
  const [rascunho, setRascunho] = useState<Rascunho | null>(null)
  const [chaveRascunho, setChaveRascunho] = useState(0)
  const [sugestoesApp, setSugestoesApp] = useState<SugestaoEndereco[]>([])
  const [historico, setHistorico] = useState<SugestaoEndereco[]>([])
  const [agenda, setAgenda] = useState<ContatoEmail[]>([])
  const [contatosAbertos, setContatosAbertos] = useState<{ nome: string; email: string; grupo: null } | null | false>(false)
  // agenda primeiro (grupos), depois cadastros do app, depois quem já trocou e-mail
  const sugestoes: SugestaoEndereco[] = [...sugestoesDaAgenda(agenda), ...sugestoesApp, ...historico]
  const [conta, setConta] = useState('')
  const [assinatura, setAssinatura] = useState<string | null>(null)
  const [respostas, setRespostas] = useState<RespostaPronta[]>([])
  const [respostasAbertas, setRespostasAbertas] = useState(false)
  const [baixandoTodos, setBaixandoTodos] = useState(false)
  /** linha com o menu de ações aberto (celular: botão ⋯) */
  const [menuLinha, setMenuLinha] = useState<number | null>(null)
  const [editandoAssinatura, setEditandoAssinatura] = useState<string | null>(null)
  const [formatado, setFormatado] = useState(true)
  const [imagens, setImagens] = useState(false)
  const [ocupado, setOcupado] = useState(false)
  const [confirmarApagar, setConfirmarApagar] = useState(false)
  const [novaPasta, setNovaPasta] = useState<string | null>(null)
  const [pastasAbertas, setPastasAbertas] = useState(false)   // só na tela estreita; no computador a lista fica sempre à vista
  const [nomePasta, setNomePasta] = useState<string | null>(null)      // renomeando a pasta atual
  const [confirmarApagarPasta, setConfirmarApagarPasta] = useState(false)
  /** U115: pastas que parecem uma segunda "Enviados" (o app não junta nem apaga sozinho) */
  const [enviadosRepetidas, setEnviadosRepetidas] = useState<string[]>([])
  const [juntando, setJuntando] = useState(false)
  const [moverAberto, setMoverAberto] = useState(false)       // caixinha "Mover para" (ícone de pasta)
  const [ajustesAberto, setAjustesAberto] = useState(false)   // menu "Ajustes ▾" do cabeçalho

  const falhou = (e: unknown) => setErro((e as Error).message)

  const carregarPastas = useCallback(async () => {
    try {
      const r = await listarPastas()
      setPastas(r.pastas.filter((p) => p.selecionavel))
      setEnviadosRepetidas(r.enviados_repetidas ?? [])
    } catch (e) { falhou(e) }
  }, [])
  async function juntarEmEnviados() {
    setJuntando(true)
    try {
      const r = await juntarEnviados()
      setAviso(r.movidas ? `${r.movidas} ${r.movidas === 1 ? 'e-mail foi' : 'e-mails foram'} para Enviados. A pasta antiga ficou (vazia): apague só se quiser.`
        : 'Nada para juntar: a pasta antiga já está vazia.')
      await carregarPastas()
    } catch (e) { falhou(e) } finally { setJuntando(false) }
  }
  const carregar = useCallback(async (p: Pasta, termo: string, f: Filtro = 'todas') => {
    setCarregando(true)
    void atualizarNaoLidas()
    try {
      const r = await listarEmails(p.nome, { busca: termo, ...(f !== 'todas' ? { filtro: f } : {}) })
      setLista(r.mensagens)
      setMais(r.mais)
      setMarcados([])
      setErro(null)
    } catch (e) {
      falhou(e)
    } finally {
      setCarregando(false)
    }
  }, [])
  useEffect(() => { void carregarPastas() }, [carregarPastas])
  useEffect(() => {
    // sugestões do "Para": cadastros do app primeiro, depois quem já trocou e-mail; falha aqui não atrapalha
    carregarContatosApp().then(setSugestoesApp, () => { /* sem sugestões do app */ })
    listarEnderecos().then((h) => {
      setConta(h.conta)
      setHistorico(h.enderecos.map((e) => ({ nome: e.nome, email: e.email, origem: 'já trocou e-mail' })))
    }, () => { /* sem histórico */ })
    listarContatosEmail().then(setAgenda, () => { /* sem agenda */ })
    lerAssinatura().then(setAssinatura, () => { /* sem assinatura */ })
    listarRespostasProntas().then(setRespostas, () => { /* sem respostas prontas */ })
  }, [])

  function escrever(r: Rascunho) {
    setRascunho(r)
    setChaveRascunho((k) => k + 1)
    setAviso(null)
  }
  useEffect(() => { void carregar(pasta, buscando, filtro) }, [carregar, pasta, buscando, filtro])

  function trocarPasta(p: Pasta) {
    setPastasAbertas(false)
    setPasta(p)
    setFiltro('todas')
    setNomePasta(null)
    setConfirmarApagarPasta(false)
    setBusca('')
    setBuscando('')
    setAberta(null)
    setRascunho(null)
    setAviso(null)
    setConfirmarApagar(false)
  }

  async function anteriores() {
    if (!lista?.length) return
    setCarregando(true)
    try {
      const r = await listarEmails(pasta.nome, { antesDe: Math.min(...lista.map((m) => m.uid)), busca: buscando, ...(filtro !== 'todas' ? { filtro } : {}) })
      setLista([...lista, ...r.mensagens])
      setMais(r.mais)
    } catch (e) {
      falhou(e)
    } finally {
      setCarregando(false)
    }
  }

  async function abrir(m: ResumoEmail) {
    setAbrindo(m.uid)
    setRascunho(null)
    setAviso(null)
    setConfirmarApagar(false)
    try {
      const msg = await lerEmail(m.uid, pasta.nome)
      setLista((l) => l?.map((x) => (x.uid === m.uid ? { ...x, lido: true } : x)) ?? l)
      setErro(null)
      setFormatado(true)
      setImagens(false)
      if (pasta.especial === 'rascunhos') {
        // rascunho abre direto para continuar escrevendo, com os anexos que já tinha
        const anexos = await Promise.all(msg.anexos.map(async (a) => ({ ...(await baixarAnexo(msg.uid, a.indice, pasta.nome)), tamanho: a.tamanho })))
        setAberta(null)
        escrever({
          para: (msg.para_lista ?? []).map((e) => e.email).join(', '), cc: (msg.cc ?? []).map((e) => e.email).join(', '),
          cco: (msg.cco ?? []).map((e) => e.email).join(', '), assunto: msg.assunto, texto: msg.texto, html: msg.html, responde_a: null,
          anexos, rascunho_uid: msg.uid, titulo: 'Continuar rascunho',
        })
        return
      }
      setAberta(msg)
    } catch (e) {
      falhou(e)
    } finally {
      setAbrindo(null)
    }
  }

  /** Ação sobre as mensagens escolhidas (ou a aberta); tira da lista quando saem da pasta. */
  async function agir(uids: number[], fazer: () => Promise<string>, saem: boolean) {
    setOcupado(true)
    try {
      setAviso(await fazer())
      setErro(null)
      if (saem) {
        setLista((l) => l?.filter((m) => !uids.includes(m.uid)) ?? l)
        setMarcados([])
        if (aberta && uids.includes(aberta.uid)) setAberta(null)
      }
    } catch (e) {
      falhou(e)
    } finally {
      setOcupado(false)
      setConfirmarApagar(false)
    }
  }
  const alvo = () => (marcados.length ? marcados : aberta ? [aberta.uid] : [])
  const naLixeira = pasta.especial === 'lixeira'

  function mover(destino: string | null) {
    const p = pastas.find((x) => x.nome === destino)
    const uids = alvo()
    if (!p || !uids.length) return
    void agir(uids, async () => {
      await moverEmails(uids, pasta.nome, p.nome)
      return `${uids.length === 1 ? 'Mensagem movida' : `${uids.length} mensagens movidas`} para ${p.rotulo}.`
    }, true)
  }
  async function moverParaNova(nome: string) {
    const uids = alvo()
    if (!uids.length || !nome) return
    await agir(uids, async () => {
      const r = await criarPasta(nome)
      await moverEmails(uids, pasta.nome, r.nome)
      await carregarPastas()
      return `Pasta ${nome} criada e ${uids.length === 1 ? 'mensagem movida' : `${uids.length} mensagens movidas`}.`
    }, true)
  }
  function apagar(uids = alvo()) {
    if (!uids.length) return
    if (naLixeira && !confirmarApagar) { setConfirmarApagar(true); return }
    void agir(uids, async () => {
      const r = await apagarEmails(uids, pasta.nome)
      return r.definitivo ? 'Apagado de vez.' : `${uids.length === 1 ? 'Mensagem foi' : `${uids.length} mensagens foram`} para a Lixeira.`
    }, true)
  }

  async function criarPastaNova(e: FormEvent) {
    e.preventDefault()
    const nome = novaPasta?.trim()
    if (!nome) return
    setOcupado(true)
    try {
      await criarPasta(nome)
      setAviso(`Pasta ${nome} criada.`)
      setNovaPasta(null)
      setErro(null)
      await carregarPastas()
    } catch (x) {
      falhou(x)
    } finally {
      setOcupado(false)
    }
  }

  const pastaDoUsuario = pasta.especial === null && pasta.nome !== 'INBOX'

  async function renomear(e: FormEvent) {
    e.preventDefault()
    const nome = nomePasta?.trim()
    if (!nome) return
    setOcupado(true)
    try {
      const r = await renomearPasta(pasta.nome, nome)
      setPasta({ ...pasta, nome: r.nome, rotulo: nome })
      setNomePasta(null)
      setAviso(`Pasta renomeada para ${nome}.`)
      setErro(null)
      await carregarPastas()
    } catch (x) {
      falhou(x)
    } finally {
      setOcupado(false)
    }
  }

  async function apagarEstaPasta() {
    if (!confirmarApagarPasta) { setConfirmarApagarPasta(true); return }
    setOcupado(true)
    try {
      const r = await apagarPasta(pasta.nome)
      const rotulo = pasta.rotulo
      trocarPasta(INBOX)
      setAviso(`Pasta ${rotulo} apagada${r.movidas_para_lixeira ? `; ${r.movidas_para_lixeira} mensage${r.movidas_para_lixeira > 1 ? 'ns foram' : 'm foi'} para a Lixeira` : ''}.`)
      setErro(null)
      await carregarPastas()
    } catch (x) {
      falhou(x)
    } finally {
      setOcupado(false)
      setConfirmarApagarPasta(false)
    }
  }

  async function baixar(indice: number) {
    if (!aberta) return
    try {
      const a = await baixarAnexo(aberta.uid, indice, pasta.nome)
      salvarArquivo(a.nome, a.tipo, a.base64)
    } catch (e) {
      falhou(e)
    }
  }

  async function baixarTodos() {
    if (!aberta) return
    setBaixandoTodos(true)
    try {
      // um por vez: o navegador pode pedir para permitir vários downloads
      for (const a of aberta.anexos) {
        const arq = await baixarAnexo(aberta.uid, a.indice, pasta.nome)
        salvarArquivo(arq.nome, arq.tipo, arq.base64)
      }
    } catch (e) {
      falhou(e)
    } finally {
      setBaixandoTodos(false)
    }
  }

  async function responder(todos: boolean) {
    if (!aberta) return
    escrever({ ...rascunhoVazio(), ...rascunhoResposta(aberta, { todos, conta, assinatura }), cco: '', responde_a: aberta.message_id,
      titulo: todos ? 'Responder a todos' : 'Responder' })
  }

  async function encaminhar() {
    if (!aberta) return
    setOcupado(true)
    try {
      const anexos = await Promise.all(aberta.anexos.map(async (a) => ({ ...(await baixarAnexo(aberta.uid, a.indice, pasta.nome)), tamanho: a.tamanho })))
      escrever({ ...rascunhoVazio(), ...rascunhoEncaminhar(aberta, assinatura), anexos, titulo: 'Encaminhar' })
    } catch (e) {
      falhou(e)
    } finally {
      setOcupado(false)
    }
  }

  async function gravarAssinatura(e: FormEvent) {
    e.preventDefault()
    if (editandoAssinatura === null) return
    setOcupado(true)
    try {
      await salvarAssinatura(editandoAssinatura)
      setAssinatura(editandoAssinatura.trim() || null)
      setEditandoAssinatura(null)
      setAviso('Assinatura salva.')
      setErro(null)
    } catch (x) {
      falhou(x)
    } finally {
      setOcupado(false)
    }
  }

  // Spam: manda para a pasta Spam da conta (a Locaweb aprende com isso); dentro do Spam, "Não é spam" volta para a entrada
  const pastaSpam = pastas.find((p) => p.especial === 'spam')
  function spam(uids = alvo()) {
    const destino = pasta.especial === 'spam' ? INBOX : pastaSpam
    if (!uids.length || !destino) return
    void agir(uids, async () => {
      await moverEmails(uids, pasta.nome, destino.nome)
      const n = uids.length === 1 ? 'Mensagem' : `${uids.length} mensagens`
      return destino === INBOX ? `${n} de volta na Caixa de entrada.` : `${n} no Spam.`
    }, true)
  }

  /** Lida/não lida e bandeirinha nas escolhidas (ou na aberta); a lista muda na hora. */
  function marcar(marca: Marca, uids = alvo()) {
    if (!uids.length) return
    const muda: Partial<ResumoEmail> = marca === 'lida' ? { lido: true } : marca === 'nao_lida' ? { lido: false }
      : { sinalizada: marca === 'sinalizada' }
    const textos: Record<Marca, string> = { lida: 'lida', nao_lida: 'não lida', sinalizada: 'sinalizada', sem_sinal: 'sem sinal' }
    void agir(uids, async () => {
      await marcarEmails(uids, pasta.nome, marca)
      setLista((l) => l?.map((x) => (uids.includes(x.uid) ? { ...x, ...muda } : x)) ?? l)
      setMarcados([])
      void atualizarNaoLidas()
      return `${uids.length === 1 ? 'Marcada' : `${uids.length} marcadas`} como ${textos[marca]}.`
    }, false)
  }

  /** Ações rápidas de uma linha: no computador aparecem ao passar o mouse; no celular, pelo botão ⋯. */
  function rapidas(m: ResumoEmail) {
    const assunto = m.assunto || '(sem assunto)'
    const itens = [
      ...(pastaSpam && pasta.especial !== 'lixeira' && pasta.especial !== 'enviados'
        ? [{ rotulo: pasta.especial === 'spam' ? 'Não é spam' : 'É spam', icone: (pasta.especial === 'spam' ? 'naoSpam' : 'spam') as NomeIcone, fazer: () => spam([m.uid]) }] : []),
      ...(!naLixeira ? [{ rotulo: 'Apagar', icone: 'lixeira' as NomeIcone, fazer: () => apagar([m.uid]) }] : []),
      m.lido ? { rotulo: 'Marcar como não lida', icone: 'naoLida' as NomeIcone, fazer: () => marcar('nao_lida', [m.uid]) }
        : { rotulo: 'Marcar como lida', icone: 'lida' as NomeIcone, fazer: () => marcar('lida', [m.uid]) },
      m.sinalizada ? { rotulo: 'Tirar sinal', icone: 'semSinal' as NomeIcone, fazer: () => marcar('sem_sinal', [m.uid]) }
        : { rotulo: 'Sinalizar', icone: 'sinal' as NomeIcone, fazer: () => marcar('sinalizada', [m.uid]) },
    ]
    const aberto = menuLinha === m.uid
    return (<>
      {/* computador: barrinha por cima da data ao passar o mouse (ou com o teclado, ao focar a linha) */}
      <div role="group" aria-label={`Ações rápidas: ${assunto}`}
        className="hidden md:group-hover:flex md:group-focus-within:flex absolute right-2 top-1/2 -translate-y-1/2 gap-1 rounded-full border border-borda bg-white px-1 shadow-sm">
        {itens.map((i) => (
          <button key={i.rotulo} type="button" disabled={ocupado} aria-label={`${i.rotulo}: ${assunto}`} title={i.rotulo}
            onClick={i.fazer} className="size-9 inline-flex items-center justify-center rounded-full text-escuro/80 hover:bg-fundo hover:text-escuro disabled:opacity-50">
            <Icone nome={i.icone} />
          </button>
        ))}
      </div>
      {/* celular: botão ⋯ abre o menu */}
      <div className="md:hidden relative flex items-center">
        <button type="button" aria-label={`Mais ações: ${assunto}`} aria-expanded={aberto} aria-haspopup="menu"
          onClick={() => setMenuLinha(aberto ? null : m.uid)} className="min-w-11 min-h-11 text-xl text-suave">⋯</button>
        {aberto && (
          <ul role="menu" aria-label={`Ações: ${assunto}`}
            className="absolute right-1 top-full z-20 w-56 rounded-xl border border-borda bg-white py-1 shadow-lg">
            {itens.map((i) => (
              <li key={i.rotulo} role="none">
                <button type="button" role="menuitem" disabled={ocupado} onClick={() => { setMenuLinha(null); i.fazer() }}
                  className="w-full min-h-11 px-3 flex items-center gap-2 text-left hover:bg-fundo">
                  <Icone nome={i.icone} className="size-5 text-suave" />{i.rotulo}
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </>)
  }

  // Tata 22/12 ("parecido com o Gmail"): ações viram ícones pequenos; o nome aparece ao passar o mouse
  const opcoesMover = pastas.filter((p) => p.nome !== pasta.nome).map((p) => ({ valor: p.nome, rotulo: p.rotulo }))
  const temSpam = pastaSpam && pasta.especial !== 'lixeira' && pasta.especial !== 'enviados'
  const botaoMover = (
    <div className="relative">
      <BotaoIcone icone="mover" rotulo="Mover" aria-expanded={moverAberto} disabled={ocupado} onClick={() => setMoverAberto((a) => !a)} />
      {moverAberto && (
        <div className="absolute left-0 top-full z-30 mt-1 w-72 rounded-xl border border-borda bg-white p-2 shadow-lg">
          <ListaBusca rotulo="Mover para" opcoes={opcoesMover} valor={null} onChange={(v) => { setMoverAberto(false); mover(v) }}
            onCriar={(t) => { setMoverAberto(false); void moverParaNova(t.trim()) }} placeholder="Escolha ou digite" />
        </div>
      )}
    </div>
  )
  const botaoApagar = (
    <BotaoIcone icone="lixeira" disabled={ocupado} onClick={() => apagar()}
      rotulo={naLixeira ? (confirmarApagar ? 'Confirmar: apagar de vez' : 'Apagar de vez') : 'Apagar'}
      className={confirmarApagar ? 'bg-erro/10 text-erro' : ''} />
  )
  const botaoSpam = temSpam && (
    <BotaoIcone icone={pasta.especial === 'spam' ? 'naoSpam' : 'spam'} rotulo={pasta.especial === 'spam' ? 'Não é spam' : 'É spam'}
      disabled={ocupado} onClick={() => spam()} />
  )
  const acoesSelecao = (
    <div className="flex items-center gap-0.5">
      {botaoMover}
      {botaoApagar}
      {botaoSpam}
      <BotaoIcone icone="lida" rotulo="Marcar como lida" disabled={ocupado} onClick={() => marcar('lida')} />
      <BotaoIcone icone="naoLida" rotulo="Marcar como não lida" disabled={ocupado} onClick={() => marcar('nao_lida')} />
      <BotaoIcone icone="sinal" rotulo="Sinalizar" disabled={ocupado} onClick={() => marcar('sinalizada')} />
      <BotaoIcone icone="semSinal" rotulo="Tirar sinal" disabled={ocupado} onClick={() => marcar('sem_sinal')} />
    </div>
  )

  return (
    <main className="p-4 flex flex-col gap-4 max-w-7xl w-full mx-auto">
      <div className="flex flex-wrap items-center justify-between gap-2 print:hidden">
        <h1 className="font-titulo font-bold text-3xl uppercase print:hidden">E-mail</h1>
        <div className="relative">
          <Botao variante="secundario" className="text-sm" aria-expanded={ajustesAberto} onClick={() => setAjustesAberto((a) => !a)}>
            Ajustes<span aria-hidden="true">&nbsp;{ajustesAberto ? '▴' : '▾'}</span>
          </Botao>
          {ajustesAberto && (
            <div role="menu" className="absolute right-0 top-full z-30 mt-1 w-52 rounded-xl border border-borda bg-white py-1 shadow-lg">
              {([['Contatos', () => setContatosAbertos(null)], ['Assinatura', () => setEditandoAssinatura(assinatura ?? '')],
                ['Respostas prontas', () => setRespostasAbertas(true)]] as [string, () => void][]).map(([r, f]) => (
                <button key={r} type="button" role="menuitem" className="block w-full min-h-11 px-4 text-left hover:bg-fundo"
                  onClick={() => { setAjustesAberto(false); f() }}>{r}</button>
              ))}
            </div>
          )}
        </div>
      </div>
      {erro && <p role="alert" className="text-erro font-bold print:hidden">{erro}</p>}
      {aviso && <p role="status" className="font-semibold print:hidden">{aviso}</p>}
      {enviadosRepetidas.length > 0 && (
        <div role="status" className="print:hidden rounded-xl border-2 border-amarelo bg-amarelo/10 p-3 flex flex-wrap items-center gap-2">
          <p className="flex-1 min-w-60">
            Há {enviadosRepetidas.length === 1 ? 'uma pasta' : 'pastas'} de enviados repetida{enviadosRepetidas.length === 1 ? '' : 's'}
            {' '}({enviadosRepetidas.map((n) => n.split(/[./]/).pop()).join(', ')}). Os e-mails dela podem ir para Enviados; nenhuma pasta é apagada.
          </p>
          <Botao variante="secundario" disabled={juntando} onClick={() => void juntarEmEnviados()}>
            {juntando ? 'Juntando…' : 'Juntar em Enviados'}
          </Botao>
        </div>
      )}
      {respostasAbertas && (
        <RespostasProntas respostas={respostas} aoMudar={async () => setRespostas(await listarRespostasProntas())}
          aoFechar={() => setRespostasAbertas(false)} />
      )}
      {contatosAbertos !== false && (
        <div className="print:hidden"><ContatosEmail key={contatosAbertos?.email ?? 'lista'} contatos={agenda} inicial={contatosAbertos}
          aoMudar={async () => setAgenda(await listarContatosEmail())} aoFechar={() => setContatosAbertos(false)} /></div>
      )}
      {editandoAssinatura !== null && (
        <form onSubmit={gravarAssinatura} aria-label="Assinatura" className="print:hidden rounded-2xl border border-borda bg-white p-4 flex flex-col gap-2">
          <label className="flex flex-col gap-1 font-semibold">
            Assinatura (vai no fim de todo e-mail escrito pelo app)
            <textarea className="campo min-h-24 font-texto" maxLength={1000} value={editandoAssinatura}
              onChange={(e) => setEditandoAssinatura(e.target.value)} placeholder={'Carlos\nStudio Pet Móvel\n(11) 96511-2022'} />
          </label>
          <div className="flex gap-2">
            <Botao type="submit" disabled={ocupado}>Salvar assinatura</Botao>
            <Botao variante="voltar" onClick={() => setEditandoAssinatura(null)}>Cancelar</Botao>
          </div>
        </form>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-[13rem_minmax(0,2fr)_minmax(0,3fr)] gap-4 items-start print:block">
        <nav aria-label="Pastas" className="print:hidden flex flex-col gap-0.5">
          <div className="flex items-center gap-2 lg:mb-2">
            <Botao className="shrink-0 gap-2 rounded-2xl px-5 shadow-sm" onClick={() => { setAberta(null); escrever(rascunhoVazio(blocoAssinatura(assinatura))) }}>
              <Icone nome="lapis" />Escrever
            </Botao>
            {/* Tata 24/12: no celular as pastas ficam fechadas, para a caixa não descer */}
            <button type="button" aria-expanded={pastasAbertas} aria-controls="pastas-email" aria-label={`Pastas: ${pasta.rotulo}`}
              onClick={() => setPastasAbertas((a) => !a)}
              className="lg:hidden flex-1 min-w-0 min-h-11 flex items-center gap-2 rounded-2xl border border-borda bg-white px-3 text-left text-sm font-semibold">
              <Icone nome="mover" className="size-5 text-suave shrink-0" />
              <span className="flex-1 truncate">{pasta.rotulo}</span>
              {(naoLidas[pasta.nome] ?? 0) > 0 && <span className="text-xs font-bold">{naoLidas[pasta.nome]}</span>}
              <span aria-hidden className="text-suave">{pastasAbertas ? '▴' : '▾'}</span>
            </button>
          </div>
          <div id="pastas-email" className={`${pastasAbertas ? 'flex' : 'hidden'} lg:flex flex-col gap-0.5 mt-2 lg:mt-0`}>
            {pastas.map((p) => (
              <button key={p.nome} type="button" onClick={() => trocarPasta(p)} aria-current={p.nome === pasta.nome ? 'page' : undefined}
                className={`flex items-center justify-between gap-2 text-left text-sm rounded-r-full pl-4 pr-3 min-h-11 ${p.nome === pasta.nome ? 'bg-amarelo/40 font-bold' : 'hover:bg-white'}`}>
                <span className="truncate">{p.rotulo}</span>
                {(naoLidas[p.nome] ?? 0) > 0 && (
                  <span className="text-xs font-bold" aria-label={`${naoLidas[p.nome]} não lidas`}>{naoLidas[p.nome]}</span>
                )}
              </button>
            ))}
            {novaPasta === null ? (
              <button type="button" className="mt-1 min-h-11 pl-4 text-left text-sm text-suave hover:text-escuro" aria-label="Nova pasta" onClick={() => setNovaPasta('')}>+ Nova pasta</button>
            ) : (
              <form onSubmit={criarPastaNova} className="flex flex-col gap-2 mt-1">
                <label className="flex flex-col gap-1 text-sm font-semibold">
                  Nome da pasta
                  <input className="campo" maxLength={60} value={novaPasta} onChange={(e) => setNovaPasta(e.target.value)} autoFocus />
                </label>
                <div className="flex gap-2">
                  <Botao type="submit" disabled={ocupado || !novaPasta.trim()}>Criar</Botao>
                  <Botao variante="voltar" onClick={() => setNovaPasta(null)}>Cancelar</Botao>
                </div>
              </form>
            )}
          </div>
        </nav>

        <section aria-label={pasta.rotulo} className="print:hidden rounded-2xl border border-borda bg-white flex flex-col">
          {pastaDoUsuario && (
            <div aria-label="Pasta" role="group" className="p-3 border-b border-borda flex flex-col gap-2">
              {nomePasta === null ? (
                <div className="flex flex-wrap gap-4 text-sm">
                  <button type="button" className="min-h-11 text-suave underline-offset-4 hover:text-escuro hover:underline" onClick={() => { setNomePasta(pasta.rotulo); setConfirmarApagarPasta(false) }}>Renomear pasta</button>
                  <button type="button" className={`min-h-11 underline-offset-4 hover:underline ${confirmarApagarPasta ? 'text-erro font-bold' : 'text-suave hover:text-escuro'}`} disabled={ocupado} onClick={() => void apagarEstaPasta()}>
                    {confirmarApagarPasta ? 'Confirmar: apagar pasta' : 'Apagar pasta'}
                  </button>
                </div>
              ) : (
                <form onSubmit={renomear} className="flex flex-wrap items-end gap-2">
                  <label className="flex flex-col gap-1 text-sm font-semibold flex-1">
                    Novo nome
                    <input className="campo" maxLength={60} value={nomePasta} onChange={(e) => setNomePasta(e.target.value)} autoFocus />
                  </label>
                  <Botao type="submit" disabled={ocupado || !nomePasta.trim()}>Salvar</Botao>
                  <Botao variante="voltar" onClick={() => setNomePasta(null)}>Cancelar</Botao>
                </form>
              )}
              {confirmarApagarPasta && <p className="text-sm">As mensagens desta pasta vão para a Lixeira antes.</p>}
            </div>
          )}
          <form className="p-2 border-b border-borda" role="search" onSubmit={(e) => { e.preventDefault(); setBuscando(busca.trim()) }}>
            <label className="flex items-center gap-2 rounded-full bg-fundo px-3 focus-within:bg-white focus-within:ring-1 focus-within:ring-claro">
              <Icone nome="buscar" className="size-5 text-suave" />
              <input className="flex-1 min-w-0 min-h-11 bg-transparent outline-none" type="search" aria-label="Buscar" placeholder={`Buscar em ${pasta.rotulo}`}
                value={busca} onChange={(e) => { setBusca(e.target.value); if (!e.target.value) setBuscando('') }} />
            </label>
          </form>
          <div className="px-1 py-1 border-b border-borda flex items-center gap-1">
            <label className="flex items-center justify-center min-w-11 min-h-11 cursor-pointer" title="Selecionar todas">
              <input type="checkbox" className="size-4" aria-label="Selecionar todas"
                checked={!!lista?.length && marcados.length === lista.length}
                onChange={(e) => setMarcados(e.target.checked ? (lista ?? []).map((m) => m.uid) : [])} />
            </label>
            {marcados.length > 0 ? (
              <div aria-label="Escolhidas" role="group" className="flex items-center gap-1">
                {acoesSelecao}
                <span className="text-sm text-suave px-1 whitespace-nowrap">{marcados.length} escolhida{marcados.length > 1 ? 's' : ''}</span>
              </div>
            ) : (
              <BotaoIcone icone="atualizar" rotulo="Atualizar" disabled={carregando}
                onClick={() => { void carregar(pasta, buscando); void carregarPastas() }} />
            )}
            {/* com mensagens escolhidas, a barra mostra só as ações (como no Gmail) */}
            <div role="group" aria-label="Filtro" className={`ml-auto gap-1 pr-1 ${marcados.length > 0 ? 'hidden' : 'flex'}`}>
              {([['todas', 'Todas'], ['nao_lidas', 'Não lidas'], ['sinalizadas', 'Sinalizadas']] as [Filtro, string][]).map(([v, r]) => (
                <button key={v} type="button" aria-pressed={filtro === v} onClick={() => setFiltro(v)}
                  className={`min-h-11 px-3 rounded-full text-sm border ${filtro === v ? 'bg-amarelo/40 border-transparent font-semibold' : 'border-borda hover:border-claro'}`}>{r}</button>
              ))}
            </div>
          </div>
          {!lista && carregando && <p className="p-4 text-suave">Carregando…</p>}
          {lista && lista.length === 0 && <p className="p-4 text-suave">{buscando || filtro !== 'todas' ? 'Nada encontrado.' : 'Pasta vazia.'}</p>}
          <ul>
            {lista?.map((m) => (
              <li key={m.uid} className={`group relative border-b border-borda last:border-0 border-l-4 flex items-stretch hover:bg-fundo ${
                m.lido ? 'border-l-transparent' : 'border-l-azul bg-azul-fundo/40'} ${aberta?.uid === m.uid ? 'bg-amarelo/20' : ''}`}>
                <label className="flex items-center px-3 min-w-11 cursor-pointer">
                  <input type="checkbox" className="size-4" aria-label={`Escolher: ${m.assunto || '(sem assunto)'}`}
                    checked={marcados.includes(m.uid)}
                    onChange={(e) => setMarcados((s) => (e.target.checked ? [...s, m.uid] : s.filter((u) => u !== m.uid)))} />
                </label>
                <button type="button" onClick={() => void abrir(m)} disabled={abrindo !== null}
                  className="flex-1 min-w-0 text-left py-3 pr-3 min-h-11 flex flex-col gap-0.5">
                  <span className="flex justify-between gap-2">
                    {/* passar o mouse no nome mostra o endereço (para ver se é spam sem abrir); no celular o endereço vem embaixo */}
                    <span className="relative min-w-0 group/remetente" title={m.de.email}>
                      <span className={`block truncate ${m.lido ? '' : 'font-bold text-azul'}`}>{m.de.nome || m.de.email}</span>
                      {m.de.nome && (
                        <span role="tooltip" className="hidden md:group-hover/remetente:block absolute left-0 top-full z-20 mt-1 whitespace-nowrap rounded-md bg-escuro px-2 py-1 text-xs font-normal text-white shadow-lg">
                          {m.de.email}
                        </span>
                      )}
                    </span>
                    <span className="text-sm text-suave shrink-0">{abrindo === m.uid ? 'Abrindo…' : quandoEmail(m.data)}</span>
                  </span>
                  {m.de.nome && <span className="md:hidden truncate text-xs text-suave">{m.de.email}</span>}
                  <span className={`truncate text-sm ${m.lido ? 'text-suave' : 'font-semibold'}`}>
                    {m.sinalizada ? <span aria-label="sinalizada">🚩 </span> : null}{m.anexo ? '📎 ' : ''}{m.assunto || '(sem assunto)'}
                  </span>
                </button>
                {rapidas(m)}
              </li>
            ))}
          </ul>
          {mais && <Botao variante="secundario" className="m-3" disabled={carregando} onClick={() => void anteriores()}>Ver mais antigas</Botao>}
        </section>

        <div className="flex flex-col gap-4">
          {aberta && !rascunho && (
            <article aria-label="Mensagem" className="rounded-2xl border border-borda bg-white p-4 flex flex-col gap-3">
              <div role="toolbar" aria-label="Ações da mensagem" className="flex flex-wrap items-center gap-0.5 -mx-2 -mt-2 print:hidden">
                <BotaoIcone icone="voltar" rotulo="Fechar mensagem" onClick={() => setAberta(null)} />
                {marcados.length === 0 && (<>
                  {botaoMover}
                  {botaoApagar}
                  {botaoSpam}
                </>)}
                <BotaoIcone icone="naoLida" rotulo="Marcar como não lida" disabled={ocupado} onClick={() => marcar('nao_lida', [aberta.uid])} />
                {lista?.find((x) => x.uid === aberta.uid)?.sinalizada ? (
                  <BotaoIcone icone="sinal" ativo rotulo="Tirar sinal" disabled={ocupado} onClick={() => marcar('sem_sinal', [aberta.uid])} />
                ) : (
                  <BotaoIcone icone="sinal" rotulo="Sinalizar" disabled={ocupado} onClick={() => marcar('sinalizada', [aberta.uid])} />
                )}
                <BotaoIcone icone="imprimir" rotulo="Imprimir" onClick={() => window.print()} />
              </div>
              <div>
                <h2 className="text-2xl font-normal">{aberta.assunto || '(sem assunto)'}</h2>
                <p className="text-sm text-suave">
                  De {aberta.de.nome ? `${aberta.de.nome} <${aberta.de.email}>` : aberta.de.email} · {quandoEmail(aberta.data)}
                  {aberta.de.email !== conta && !agenda.some((c) => c.email === aberta.de.email) && !sugestoesApp.some((c) => c.email === aberta.de.email) && (
                    <> · <button type="button" className="underline" onClick={() => setContatosAbertos({ nome: aberta.de.nome, email: aberta.de.email, grupo: null })}>
                      Salvar nos contatos
                    </button></>
                  )}
                </p>
                {(aberta.para_lista?.length ?? 0) > 0 && (
                  <p className="text-sm text-suave">Para {aberta.para_lista!.map((e) => e.nome || e.email).join(', ')}</p>
                )}
                {(aberta.cc?.length ?? 0) > 0 && <p className="text-sm text-suave">Cc {aberta.cc!.map((e) => e.nome || e.email).join(', ')}</p>}
              </div>
              {aberta.anexos.length > 0 && (
                <section aria-label="Anexos" className="rounded-xl bg-fundo p-2 flex flex-col gap-2 print:hidden">
                  <div className="flex items-center justify-between gap-2 px-1">
                    <span className="text-sm font-semibold">
                      📎 {aberta.anexos.length} {aberta.anexos.length === 1 ? 'anexo' : 'anexos'} · {tamanhoArquivo(aberta.anexos.reduce((t, a) => t + a.tamanho, 0))}
                    </span>
                    {aberta.anexos.length > 1 && (
                      <button type="button" className="text-sm underline min-h-11 px-1" disabled={baixandoTodos} onClick={() => void baixarTodos()}>
                        {baixandoTodos ? 'Baixando…' : 'Baixar todos'}
                      </button>
                    )}
                  </div>
                  <ul className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                    {aberta.anexos.map((a) => {
                      const selo = seloAnexo(a.nome, a.tipo)
                      return (
                        <li key={a.indice}>
                          <button type="button" aria-label={`Baixar ${a.nome} (${tamanhoArquivo(a.tamanho)})`} title={`Baixar ${a.nome}`}
                            onClick={() => void baixar(a.indice)}
                            className="w-full min-h-11 flex items-center gap-2 rounded-lg border border-borda bg-white px-2 py-1.5 text-left hover:border-escuro">
                            <span aria-hidden className={`${selo.cor} text-white text-[10px] font-bold rounded px-1.5 py-1 shrink-0 w-10 text-center`}>{selo.texto}</span>
                            <span className="min-w-0 flex-1">
                              <span className="block truncate text-sm font-semibold">{a.nome}</span>
                              <span className="block text-xs text-suave">{tamanhoArquivo(a.tamanho)}</span>
                            </span>
                            <span aria-hidden className="text-suave shrink-0">⬇</span>
                          </button>
                        </li>
                      )
                    })}
                  </ul>
                </section>
              )}
              {aberta.html && (
                <div className="flex flex-wrap gap-2 text-sm print:hidden">
                  <button type="button" className="underline min-h-11" onClick={() => setFormatado(!formatado)}>
                    {formatado ? 'Ver só o texto' : 'Ver formatado'}
                  </button>
                  {formatado && !imagens && (
                    <button type="button" className="underline min-h-11" onClick={() => setImagens(true)}>Mostrar imagens</button>
                  )}
                </div>
              )}
              {aberta.html && formatado ? (
                <iframe title="Mensagem formatada" sandbox="allow-popups allow-popups-to-escape-sandbox"
                  srcDoc={paginaHtml(aberta.html, imagens)} className="w-full min-h-[60vh] rounded-xl border border-borda bg-white" />
              ) : (
                <div className="whitespace-pre-wrap break-words font-texto">{aberta.texto || '(mensagem sem texto)'}</div>
              )}
              <div className="flex flex-wrap gap-2 pt-2 print:hidden">
                <button type="button" className="inline-flex min-h-11 items-center gap-2 rounded-full border border-claro px-4 text-sm font-semibold hover:bg-fundo"
                  onClick={() => void responder(false)}><Icone nome="responder" className="size-4" />Responder</button>
                {((aberta.para_lista?.length ?? 0) + (aberta.cc?.length ?? 0)) > 1 && (
                  <button type="button" className="inline-flex min-h-11 items-center gap-2 rounded-full border border-claro px-4 text-sm font-semibold hover:bg-fundo"
                    onClick={() => void responder(true)}><Icone nome="responderTodos" className="size-4" />Responder a todos</button>
                )}
                <button type="button" className="inline-flex min-h-11 items-center gap-2 rounded-full border border-claro px-4 text-sm font-semibold hover:bg-fundo"
                  disabled={ocupado} onClick={() => void encaminhar()}><Icone nome="encaminhar" className="size-4" />Encaminhar</button>
              </div>
            </article>
          )}

          {rascunho && (
            <EscreverEmail key={chaveRascunho} inicial={rascunho} sugestoes={sugestoes} respostas={respostas}
              aoCancelar={() => setRascunho(null)}
              aoTerminar={(msg, rascunhoMudou) => {
                setRascunho(null)
                setAviso(msg)
                setErro(null)
                if (rascunhoMudou && pasta.especial === 'rascunhos') void carregar(pasta, buscando)
              }} />
          )}
        </div>
      </div>
    </main>
  )
}
