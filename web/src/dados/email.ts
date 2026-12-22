import { supabase } from '../lib/supabase'

/** Chama a Edge Function "email" (falecom pela Locaweb; senha só no servidor). Só administrador. */
async function chamarEmail<T>(body: Record<string, unknown>): Promise<T> {
  if (!supabase) throw new Error('O sistema ainda não está ligado ao banco.')
  const { data, error } = await supabase.functions.invoke('email', { body })
  if (error) {
    let msg = 'Não foi possível falar com o e-mail. Tente de novo.'
    try {
      const corpo = await (error as { context?: Response }).context?.json()
      if (corpo?.erro) msg = corpo.erro
    } catch {
      /* corpo sem JSON: fica a mensagem padrão */
    }
    throw new Error(msg)
  }
  return data as T
}

export const testarEmail = () => chamarEmail<{ ok: true; email: string }>({ acao: 'testar' })

export type AnexoEnvio = { nome: string; tipo: string; base64: string }

/** Destinatários: texto "a@x, b@y" ou lista. `rascunho_uid`: rascunho que este e-mail substitui (sai de Rascunhos). */
export type Composicao = {
  para: string | string[]; cc?: string | string[]; cco?: string | string[]; assunto: string; texto: string
  /** com formatação: vai junto com o texto (o e-mail leva os dois) */
  html?: string | null
  responde_a?: string | null; anexos?: AnexoEnvio[]; rascunho_uid?: number | null
}

/** `copia_enviados` falso = o e-mail FOI enviado, mas a cópia não ficou em Enviados (`erro_copia` diz o motivo). */
export const enviarEmail = (e: Composicao) =>
  chamarEmail<{ ok: true; copia_enviados: boolean; erro_copia?: string }>({ acao: 'enviar', ...e })
/** Só guarda a cópia em Enviados (não envia de novo): para o "Tentar guardar de novo" (U115). */
export const guardarEnviado = (e: Composicao) => chamarEmail<{ ok: true }>({ acao: 'guardar_enviado', ...e })

export const salvarRascunho = (e: Composicao) => chamarEmail<{ ok: true }>({ acao: 'salvar_rascunho', ...e })

export type Pasta = {
  nome: string; rotulo: string; especial: 'entrada' | 'enviados' | 'lixeira' | 'rascunhos' | 'spam' | null; selecionavel: boolean
}
export type ResumoEmail = {
  uid: number; de: { nome: string; email: string }; assunto: string; data: string | null; lido: boolean; tamanho: number
  anexo?: boolean
  sinalizada?: boolean
}
export type AnexoLido = { indice: number; nome: string; tipo: string; tamanho: number }
export type EmailLido = {
  uid: number; de: { nome: string; email: string }; para: string; assunto: string; data: string | null
  message_id: string | null; texto: string; anexos: AnexoLido[]
  para_lista?: { nome: string; email: string }[]; cc?: { nome: string; email: string }[]; cco?: { nome: string; email: string }[]
  /** HTML original; o app mostra numa moldura isolada */
  html?: string | null
}

/** `enviados_repetidas`: pastas que parecem uma segunda "Enviados" (o app só avisa; juntar é no toque). */
export const listarPastas = () =>
  chamarEmail<{ pastas: Pasta[]; separador: string; enviados_repetidas?: string[] }>({ acao: 'pastas' })
/** Move as mensagens das pastas de enviados repetidas para Enviados. Não apaga nenhuma pasta. */
export const juntarEnviados = () => chamarEmail<{ ok: true; movidas: number }>({ acao: 'juntar_enviados' })
export const criarPasta = (nome: string) => chamarEmail<{ ok: true; nome: string }>({ acao: 'criar_pasta', nome })

/** 30 mais recentes da pasta (mais novas primeiro); `antesDe` = menor uid já mostrado; `busca` procura no remetente, assunto e texto. */
export const listarEmails = (pasta = 'INBOX', opcoes: { antesDe?: number; busca?: string; filtro?: Filtro } = {}) =>
  chamarEmail<{ mensagens: ResumoEmail[]; total: number; mais: boolean }>({
    acao: 'listar', pasta, antes_de: opcoes.antesDe ?? null, busca: opcoes.busca?.trim() || null,
    ...(opcoes.filtro && opcoes.filtro !== 'todas' ? { filtro: opcoes.filtro } : {}),
  })

/** Abre uma mensagem (marca como lida na Locaweb). */
export const lerEmail = (uid: number, pasta = 'INBOX') => chamarEmail<EmailLido>({ acao: 'ler', pasta, uid })
export const baixarAnexo = (uid: number, indice: number, pasta = 'INBOX') =>
  chamarEmail<AnexoEnvio>({ acao: 'anexo', pasta, uid, indice })
export const moverEmails = (uids: number[], pasta: string, destino: string) =>
  chamarEmail<{ ok: true }>({ acao: 'mover', pasta, uids, destino })
/** Vai para a Lixeira; quem já está na Lixeira é apagado de vez (`definitivo`). */
export const apagarEmails = (uids: number[], pasta: string) =>
  chamarEmail<{ ok: true; definitivo: boolean }>({ acao: 'apagar', pasta, uids })
export type Marca = 'lida' | 'nao_lida' | 'sinalizada' | 'sem_sinal'
/** Lida/não lida e bandeirinha (sinalizada), em uma ou várias. */
export const marcarEmails = (uids: number[], pasta: string, marca: Marca) => chamarEmail<{ ok: true }>({ acao: 'marcar', pasta, uids, marca })
/** Não lidas por pasta (nome IMAP → número). */
export const contarNaoLidas = () => chamarEmail<{ nao_lidas: Record<string, number> }>({ acao: 'contagens' })
export type Filtro = 'todas' | 'nao_lidas' | 'sinalizadas'
export const renomearPasta = (pasta: string, nome: string) => chamarEmail<{ ok: true; nome: string }>({ acao: 'renomear_pasta', pasta, nome })
/** Mensagens da pasta vão antes para a Lixeira. */
export const apagarPasta = (pasta: string) => chamarEmail<{ ok: true; movidas_para_lixeira: number }>({ acao: 'apagar_pasta', pasta })

// ---------------------------------------------------------------- contatos e assinatura
/** `emails`: sugestão de grupo (ex.: Contabilidade), que põe todos os e-mails do grupo de uma vez. */
export type Sugestao = { nome: string; email: string; origem: string; emails?: string[] }

export type ContatoEmail = { id: string; nome: string; email: string; grupo: string | null }

export async function listarContatosEmail(): Promise<ContatoEmail[]> {
  if (!supabase) return []
  const r = await supabase.from('contato_email').select('id, nome, email, grupo').order('grupo', { nullsFirst: false }).order('nome')
  if (r.error) throw new Error('Não deu para carregar os contatos de e-mail.')
  return r.data as ContatoEmail[]
}

export async function salvarContatoEmail(c: Omit<ContatoEmail, 'id'> & { id?: string }): Promise<void> {
  if (!supabase) throw new Error('O sistema ainda não está ligado ao banco.')
  const dados = { nome: c.nome.trim(), email: c.email.trim().toLowerCase(), grupo: c.grupo?.trim() || null }
  const r = c.id ? await supabase.from('contato_email').update(dados).eq('id', c.id) : await supabase.from('contato_email').insert(dados)
  if (r.error) throw new Error(r.error.code === '23505' ? 'Esse e-mail já está nos contatos.' : r.error.code === '23514' ? 'Confira o nome e o e-mail.' : 'Não deu para salvar o contato.')
}

export async function apagarContatoEmail(id: string): Promise<void> {
  if (!supabase) throw new Error('O sistema ainda não está ligado ao banco.')
  const r = await supabase.from('contato_email').delete().eq('id', id)
  if (r.error) throw new Error('Não deu para apagar o contato.')
}


/** Quem já trocou e-mail com a conta (Caixa de entrada e Enviados) e o endereço da própria conta. */
export const listarEnderecos = () =>
  chamarEmail<{ enderecos: { nome: string; email: string; vezes: number }[]; conta: string }>({ acao: 'enderecos' })

/** E-mails cadastrados no app: contatos dos clientes e prestadores. */
export async function carregarContatosApp(): Promise<Sugestao[]> {
  if (!supabase) return []
  const [c, p] = await Promise.all([
    supabase.from('contato').select('nome, email, cliente!contato_cliente_id_fkey(nome)').not('email', 'is', null),
    supabase.from('prestador').select('nome, email').not('email', 'is', null),
  ])
  if (c.error || p.error) throw new Error('Não deu para carregar os contatos do app.')
  const contatos = (c.data ?? []) as unknown as { nome: string; email: string; cliente: { nome: string } | null }[]
  return [
    ...contatos.map((x) => ({ nome: x.nome, email: x.email, origem: x.cliente ? `cliente ${x.cliente.nome}` : 'cliente' })),
    ...((p.data ?? []) as { nome: string; email: string }[]).map((x) => ({ nome: x.nome, email: x.email, origem: 'prestador' })),
  ]
}

export async function lerAssinatura(): Promise<string | null> {
  if (!supabase) return null
  const r = await supabase.from('empresa').select('assinatura_email').limit(1).maybeSingle()
  if (r.error) throw new Error('Não deu para ler a assinatura.')
  return (r.data as { assinatura_email: string | null } | null)?.assinatura_email ?? null
}

export async function salvarAssinatura(texto: string): Promise<void> {
  if (!supabase) throw new Error('O sistema ainda não está ligado ao banco.')
  const atual = await supabase.from('empresa').select('id').limit(1).maybeSingle()
  if (atual.error || !atual.data) throw new Error('Empresa não encontrada.')
  const r = await supabase.from('empresa').update({ assinatura_email: texto.trim() || null }).eq('id', (atual.data as { id: string }).id)
  if (r.error) throw new Error('Não deu para salvar a assinatura.')
}

// ---------------------------------------------------------------- respostas prontas
export type RespostaPronta = { id: string; titulo: string; texto: string }

export async function listarRespostasProntas(): Promise<RespostaPronta[]> {
  if (!supabase) return []
  const r = await supabase.from('resposta_pronta').select('id, titulo, texto').order('titulo')
  if (r.error) throw new Error('Não deu para carregar as respostas prontas.')
  return r.data as RespostaPronta[]
}

export async function salvarRespostaPronta(rp: Omit<RespostaPronta, 'id'> & { id?: string }): Promise<void> {
  if (!supabase) throw new Error('O sistema ainda não está ligado ao banco.')
  const dados = { titulo: rp.titulo.trim(), texto: rp.texto.trim() }
  const r = rp.id ? await supabase.from('resposta_pronta').update(dados).eq('id', rp.id) : await supabase.from('resposta_pronta').insert(dados)
  if (r.error) throw new Error(r.error.code === '23505' ? 'Já existe uma resposta pronta com esse título.' : 'Confira o título e o texto.')
}

export async function apagarRespostaPronta(id: string): Promise<void> {
  if (!supabase) throw new Error('O sistema ainda não está ligado ao banco.')
  const r = await supabase.from('resposta_pronta').delete().eq('id', id)
  if (r.error) throw new Error('Não deu para apagar a resposta pronta.')
}
