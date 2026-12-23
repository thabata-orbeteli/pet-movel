import { supabase } from '../lib/supabase'
import type { Feriado, FeriadoForm } from '../lib/feriados'
import { mensagemErro } from './clientes'
import { definirEmpresa, empresaAtual, type Modulo } from '../lib/empresa'

function banco() {
  if (!supabase) throw new Error('O sistema ainda não está ligado ao banco.')
  return supabase
}
function ok<T>(r: { data: T | null; error: { code?: string; message?: string } | null }): T {
  if (r.error) throw new Error(mensagemErro(r.error))
  return r.data as T
}

// ---------------------------------------------------------------- vans
export type Van = { id: string; nome: string; placa: string | null; ativa: boolean; vencimento_licenciamento: string | null }

export const listarVans = async () =>
  ok<Van[]>(await banco().from('van').select('id, nome, placa, ativa, vencimento_licenciamento').order('nome'))
export const criarVan = async (nome: string, placa: string | null, vencimentoLicenciamento: string | null = null) =>
  void ok(await banco().from('van').insert({ nome, placa, vencimento_licenciamento: vencimentoLicenciamento }))
export const editarVan = async (id: string, nome: string, placa: string | null, vencimentoLicenciamento: string | null = null) =>
  void ok(await banco().from('van').update({ nome, placa, vencimento_licenciamento: vencimentoLicenciamento }).eq('id', id))
export const ativarVan = async (id: string, ativa: boolean) =>
  void ok(await banco().from('van').update({ ativa }).eq('id', id))

// ---------------------------------------------------------------- multas das vans (só o administrador)
export type Multa = {
  id: string; van_id: string; data_hora: string; local: string | null; descricao: string | null; valor: number
  vencimento: string; pago_em: string | null; observacao: string | null; foto: string | null
}
export type MultaForm = Omit<Multa, 'id' | 'pago_em' | 'foto'>

export const listarMultas = async (vanId: string) =>
  ok<Multa[]>(await banco().from('multa_van')
    .select('id, van_id, data_hora, local, descricao, valor, vencimento, pago_em, observacao, foto')
    .eq('van_id', vanId).order('data_hora', { ascending: false }))

/** Grava a multa; com foto, sobe antes para o bucket "multas" (pasta da empresa). */
export async function criarMulta(f: MultaForm, foto: Blob | null, empresaId: string | null): Promise<void> {
  const id = crypto.randomUUID()
  let caminho: string | null = null
  if (foto && empresaId) {
    caminho = `${empresaId}/${id}.jpg`
    const r = await banco().storage.from('multas').upload(caminho, foto, { contentType: 'image/jpeg' })
    if (r.error) throw new Error('Não foi possível enviar a foto do auto.')
  }
  ok(await banco().from('multa_van').insert({ ...f, id, foto: caminho }))
}
export const marcarMultaPaga = async (id: string, pagoEm: string) =>
  void ok(await banco().from('multa_van').update({ pago_em: pagoEm }).eq('id', id))
export const desmarcarMultaPaga = async (id: string) =>
  void ok(await banco().from('multa_van').update({ pago_em: null }).eq('id', id))

/** Empresa do administrador logado (pasta das fotos). */
export async function lerEmpresaId(): Promise<string | null> {
  return (ok<{ id: string } | null>(await banco().from('empresa').select('id').maybeSingle()))?.id ?? null
}

/** Link temporário (1 hora) para ver a foto do auto. */
export async function linkFotoMulta(caminho: string): Promise<string> {
  const r = await banco().storage.from('multas').createSignedUrl(caminho, 3600)
  if (r.error || !r.data) throw new Error('Não foi possível abrir a foto.')
  return r.data.signedUrl
}

// ---------------------------------------------------------------- feriados
export const listarFeriados = async (ano: number) =>
  ok<Feriado[]>(
    await banco().from('feriado').select('id, data, nome, abrangencia, cidade, meio_expediente, trabalha')
      .gte('data', `${ano}-01-01`).lte('data', `${ano}-12-31`).order('data').order('nome'),
  )
export const criarFeriado = async (f: FeriadoForm) => void ok(await banco().from('feriado').insert(f))
export const editarFeriado = async (id: string, f: FeriadoForm) =>
  void ok(await banco().from('feriado').update(f).eq('id', id))
/** Vai trabalhar no feriado? Vale para o dia (nacional e estadual na mesma data respondem juntos). */
export const definirTrabalhaFeriado = async (data: string, trabalha: boolean) =>
  void ok(await banco().from('feriado').update({ trabalha }).eq('data', data).in('abrangencia', ['nacional', 'estadual']))
export const apagarFeriado = async (id: string) => void ok(await banco().from('feriado').delete().eq('id', id))

// ---------------------------------------------------------------- categorias de gasto
/** Onde a categoria aparece: no "Gastei" do caixa da van, em "Despesas do mês" ou nas duas. */
export type UsoCategoria = 'van' | 'mes' | 'ambos'
/** codigo preenchido = categoria fixa do sistema (hoje só 'das'): não muda nem desativa. */
export type CategoriaGasto = {
  id: string; nome: string; ordem: number; ativa: boolean; uso: UsoCategoria; codigo: string | null
  /** grupo (ex.: "Vans") e o rótulo "Grupo › Nome" que aparece nas listas (D-162) */
  grupo: string | null; rotulo: string
  /** compra desta categoria já vem com "Todas as vans" na fatura do cartão (Thábata 16/12) */
  dividir_todas?: boolean
}

export const listarCategoriasGasto = async () =>
  ok<CategoriaGasto[]>(await banco().from('categoria_gasto').select('id, nome, ordem, ativa, uso, codigo, grupo, rotulo, dividir_todas').order('ordem').order('rotulo'))
export const criarCategoriaGasto = async (nome: string, ordem: number, uso: UsoCategoria = 'ambos', grupo: string | null = null) =>
  ok<{ id: string }>(await banco().from('categoria_gasto').insert({ nome, ordem, uso, grupo }).select('id').single()).id
export const mudarGrupoCategoriaGasto = async (id: string, grupo: string | null) =>
  void ok(await banco().from('categoria_gasto').update({ grupo }).eq('id', id))
export const mudarUsoCategoriaGasto = async (id: string, uso: UsoCategoria) =>
  void ok(await banco().from('categoria_gasto').update({ uso }).eq('id', id))
export const renomearCategoriaGasto = async (id: string, nome: string) =>
  void ok(await banco().from('categoria_gasto').update({ nome }).eq('id', id))
export const dividirTodasCategoriaGasto = async (id: string, dividir_todas: boolean) =>
  void ok(await banco().from('categoria_gasto').update({ dividir_todas }).eq('id', id))
export const ativarCategoriaGasto = async (id: string, ativa: boolean) =>
  void ok(await banco().from('categoria_gasto').update({ ativa }).eq('id', id))

// ---------------------------------------------------------------- usuários e Edge Function
export type UsuarioAcesso = {
  id: string; login: string; nome: string; perfil: 'admin' | 'van'; van_id: string | null; ativo: boolean
}

export const listarUsuarios = async () =>
  ok<UsuarioAcesso[]>(await banco().from('usuario').select('id, login, nome, perfil, van_id, ativo').order('nome'))

async function chamarAcessos<T>(body: Record<string, unknown>): Promise<T> {
  const { data, error } = await banco().functions.invoke('acessos', { body })
  if (error) {
    let msg = 'Não foi possível concluir. Tente de novo.'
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

export const criarAcesso = (a: {
  login: string; nome: string; perfil: 'admin' | 'van'; van_id?: string | null; senha: string
}) => chamarAcessos<{ id: string }>({ acao: 'criar', ...a })
export const trocarSenha = (usuario_id: string, senha: string) =>
  chamarAcessos<{ ok: true }>({ acao: 'senha', usuario_id, senha })
export const mudarAtivo = (usuario_id: string, ativo: boolean) =>
  chamarAcessos<{ ok: true }>({ acao: 'ativo', usuario_id, ativo })

// ---------------------------------------------------------------- alerta de espera do planejamento
/** Minutos de espera até o card do planejamento acender (1 a 120). */
export async function salvarMinutosAlerta(minutos: number): Promise<void> {
  const b = banco()
  const atual = ok<{ id: string } | null>(await b.from('empresa').select('id').limit(1).maybeSingle())
  if (!atual) throw new Error('Empresa não encontrada.')
  ok(await b.from('empresa').update({ minutos_espera_alerta: minutos }).eq('id', atual.id))
}

export async function lerMinutosAlerta(): Promise<number> {
  const r = ok<{ minutos_espera_alerta: number } | null>(await banco().from('empresa').select('minutos_espera_alerta').limit(1).maybeSingle())
  return r?.minutos_espera_alerta ?? 10
}

// ---------------------------------------------------------------- dados da empresa (R80)
export type DadosEmpresa = {
  chave_pix: string | null
  whatsapp: string | null
  email: string | null
  site: string | null
  texto_lembrete: string | null
  // recibo de distribuição de lucros (U34)
  razao_social: string | null
  cnpj: string | null
  endereco: string | null
  cidade_recibo: string | null
  recibo_numero_inicial: number | null
  /** U41: nome usado nos textos da tela ("Avisar o Carlos"); vazio = "o administrador" */
  nome_responsavel?: string | null
  /** dias da semana de trabalho (1 = segunda … 7 = domingo); fora deles não há ponto pendente (Thábata 16/12) */
  dias_trabalho?: number[] | null
  /** 200200: módulos ligados */
  modulos?: Modulo[] | null
  /** U82: limite de pets por van por dia (padrão 10) para as sugestões de encaixe e o aviso da Agenda */
  limite_pets_van?: number | null
}
const CAMPOS_EMPRESA = 'chave_pix, whatsapp, email, site, texto_lembrete, razao_social, cnpj, endereco, cidade_recibo, recibo_numero_inicial, nome_responsavel, dias_trabalho, modulos, limite_pets_van'

export async function lerEmpresa(): Promise<DadosEmpresa | null> {
  return ok<DadosEmpresa | null>(await banco().from('empresa').select(CAMPOS_EMPRESA).limit(1).maybeSingle())
}

/** Só o admin (a política do banco recusa a van). Vazio vira nulo (o lembrete volta ao texto padrão). */
export async function salvarEmpresa(d: DadosEmpresa): Promise<void> {
  const b = banco()
  const atual = ok<{ id: string } | null>(await b.from('empresa').select('id').limit(1).maybeSingle())
  if (!atual) throw new Error('Empresa não encontrada.')
  const limpo = (v: string | null) => (v && v.trim() ? v.trim() : null)
  ok(await b.from('empresa').update({
    chave_pix: limpo(d.chave_pix), whatsapp: limpo(d.whatsapp), email: limpo(d.email), site: limpo(d.site),
    texto_lembrete: limpo(d.texto_lembrete),
    razao_social: limpo(d.razao_social), cnpj: limpo(d.cnpj), endereco: limpo(d.endereco), cidade_recibo: limpo(d.cidade_recibo),
    recibo_numero_inicial: d.recibo_numero_inicial, nome_responsavel: limpo(d.nome_responsavel ?? null),
    ...(d.dias_trabalho ? { dias_trabalho: [...d.dias_trabalho].sort() } : {}),
    ...(d.modulos ? { modulos: [...d.modulos].sort() } : {}),
    ...(d.limite_pets_van ? { limite_pets_van: d.limite_pets_van } : {}),
  }).eq('id', atual.id))
  definirEmpresa({ ...empresaAtual(), nome_responsavel: limpo(d.nome_responsavel ?? null), ...(d.modulos ? { modulos: d.modulos } : {}) })
}

// ---------------------------------------------------------------- sócios (U33; só o admin)
export type Socio = {
  id: string; nome: string; cpf: string | null; pro_labore: number | null; retirada_padrao: number | null; ativo: boolean
}
export type SocioForm = Omit<Socio, 'id'>

export const listarSocios = async () =>
  ok<Socio[]>(await banco().from('socio').select('id, nome, cpf, pro_labore, retirada_padrao, ativo').order('nome'))

/** Sem id cria; com id edita. */
export async function salvarSocio(f: SocioForm, id?: string): Promise<void> {
  const b = banco().from('socio')
  ok(id ? await b.update(f).eq('id', id) : await b.insert(f))
}

// ---------------------------------------------------------------- administrador que trabalha na van (0191)

export type FuncaoVan = 'banhista' | 'tosador' | 'motorista'
export type TrabalhoAdmin = { usuario_id: string; funcoes: FuncaoVan[] | null; ativo: boolean }

/** Funções na van de cada administrador (o cadastro de prestador escondido, sem custo, ligado ao login). */
export const listarTrabalhoAdmin = async () =>
  ok<TrabalhoAdmin[]>(await banco().from('prestador').select('usuario_id, funcoes, ativo').not('usuario_id', 'is', null))

/** Marca o que o administrador pode fazer na van (lista vazia = não trabalha na van). */
export async function definirTrabalhoAdmin(usuarioId: string, funcoes: FuncaoVan[]) {
  ok(await banco().rpc('definir_trabalho_admin', { p_usuario: usuarioId, p_funcoes: funcoes }))
}
