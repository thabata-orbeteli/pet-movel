/**
 * "Baixar todos os cadastros" (Thábata 19/12): tudo o que existe hoje no app numa planilha para o Carlos conferir.
 * Recebe o JSON de exportar_cadastros() e monta as abas. "O que falta" só aponta campo vazio; o que está
 * preenchido errado o Carlos marca nas colunas "Conferido" e "Correção".
 */
import type { Aba, Celula } from './planilha'

type Linha = Record<string, unknown>
export type Exportacao = {
  gerado_em: string
  clientes: Linha[]; enderecos: Linha[]; contatos: Linha[]; pets: Linha[]
  agenda_fixa: Linha[]; mensais: Linha[]; nf: Linha[]; agendamentos: Linha[]
}

const DIAS: Record<number, string> = { 1: 'seg', 2: 'ter', 3: 'qua', 4: 'qui', 5: 'sex', 6: 'sáb' }
const SEMANA_MES: Record<number, string> = { 1: '1ª', 2: '2ª', 3: '3ª', 4: '4ª', [-1]: 'última' }
const QUEM: Record<string, string> = { dono: 'Dono(a)', familiar: 'Familiar', funcionaria: 'Funcionária', portaria: 'Portaria', outro: 'Outro' }
const CONFERIR = ['Conferido (Carlos)', 'Correção (Carlos)']

const t = (x: unknown) => (x === null || x === undefined ? '' : String(x).trim())
const sim = (x: unknown) => (x ? 'Sim' : '')
const hora = (x: unknown) => t(x).slice(0, 5)
const nomeGenerico = (nome: unknown) => /^Pet \d+$/.test(t(nome))
const ativo = (l: Linha) => l.ativo !== false

export function dataBr(x: unknown): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(t(x))
  return m ? `${m[3]}/${m[2]}/${m[1]}` : ''
}

export function whatsapp(x: unknown): string {
  const m = /^\+55(\d{2})(\d{4,5})(\d{4})$/.exec(t(x))
  return m ? `(${m[1]}) ${m[2]}-${m[3]}` : t(x)
}

function porCliente(lista: Linha[]): Map<string, Linha[]> {
  const g = new Map<string, Linha[]>()
  for (const l of lista) {
    const id = t(l.cliente_id)
    g.set(id, [...(g.get(id) ?? []), l])
  }
  return g
}

const janela = (l: Linha) => (l.janela_inicio ? `${hora(l.janela_inicio)}–${hora(l.janela_fim)}` : '')

function textoAgenda(r: Linha): string {
  let extra = ''
  // U102: sem letras A/B/C/D; 3 a 8 semanas aparecem como "a cada N semanas"
  if (r.frequencia === 'semanas') return `a cada ${t(r.intervalo_semanas)} semanas ${DIAS[Number(r.dia_semana)] ?? '?'} ${t(r.van_nome)}${janela(r) ? ` ${janela(r)}` : ''}`
  if (r.frequencia === 'mensal' && r.semana_do_mes !== null && r.semana_do_mes !== undefined)
    extra = ` (${SEMANA_MES[Number(r.semana_do_mes)] ?? t(r.semana_do_mes)} semana)`
  const j = janela(r)
  return `${t(r.frequencia)}${extra} ${DIAS[Number(r.dia_semana)] ?? '?'} ${t(r.van_nome)}${j ? ` ${j}` : ''}`
}

/** O que falta no cadastro do cliente (campos vazios). */
export function faltaCliente(c: Linha, pets: Linha[], contatos: Linha[]): string[] {
  const falta: string[] = []
  const temCond = !!c.condominio_id
  const casa = c.cond_tipo === 'casas'
  if (!temCond && !t(c.rua)) falta.push('endereço')
  if (temCond && !t(c.apto)) falta.push(casa ? 'casa' : 'apto')
  if (temCond && !casa && !t(c.torre)) falta.push('torre')
  if (!temCond && t(c.rua)) {
    if (!t(c.numero)) falta.push('número')
    if (!t(c.bairro)) falta.push('bairro')
    if (!t(c.cep)) falta.push('CEP')
  }
  if (!contatos.length) falta.push('contato')
  else if (!contatos.some((x) => x.paga)) falta.push('quem paga')
  if (!pets.length) falta.push('pet')
  if (pets.some((p) => nomeGenerico(p.nome))) falta.push('nome do pet')
  if (pets.some((p) => !p.raca_id)) falta.push('raça do pet')
  if (c.completar_endereco) falta.push('marcado "completar endereço"')
  return falta
}

export function abasCadastros(d: Exportacao): Aba[] {
  const clientes = [...d.clientes].sort((a, b) =>
    Number(!ativo(a)) - Number(!ativo(b)) || t(a.nome).localeCompare(t(b.nome), 'pt-BR'))
  const pets = porCliente(d.pets), contatos = porCliente(d.contatos), enderecos = porCliente(d.enderecos)
  const fixa = porCliente(d.agenda_fixa), mensais = porCliente(d.mensais), nfs = porCliente(d.nf)
  const nome = new Map(clientes.map((c) => [t(c.id), t(c.nome)]))
  const cond = new Map(clientes.map((c) => [t(c.id), t(c.cond_nome)]))
  const nomeCli = (l: Linha) => nome.get(t(l.cliente_id)) ?? '?'
  const condCli = (l: Linha) => cond.get(t(l.cliente_id)) ?? ''
  const ordemCli = (a: Linha, b: Linha) => nomeCli(a).localeCompare(nomeCli(b), 'pt-BR')

  const conta = { ativos: 0, completos: 0, fixa: 0, mensal: 0, pets: 0, contatos: d.contatos.length }
  const faltaContagem = new Map<string, number>()
  const faltaPetContagem = new Map<string, number>()
  const somar = (m: Map<string, number>, k: string) => m.set(k, (m.get(k) ?? 0) + 1)

  // ---------- Clientes
  const linhasClientes: Celula[][] = clientes.map((c) => {
    const id = t(c.id)
    const ps = (pets.get(id) ?? []).filter(ativo)
    const cs = contatos.get(id) ?? []
    const princ = cs.find((x) => x.principal_agenda) ?? cs[0]
    const temCond = !!c.condominio_id
    const agenda = [...(fixa.get(id) ?? [])]
      .sort((a, b) => Number(a.dia_semana) - Number(b.dia_semana) || t(a.van_nome).localeCompare(t(b.van_nome)))
      .map(textoAgenda).join('; ')
    const mensal = (mensais.get(id) ?? []).find(ativo)
    const falta = faltaCliente(c, ps, cs)
    if (ativo(c)) {
      conta.ativos++
      if (!falta.length) conta.completos++
      if (agenda) conta.fixa++
      if (mensal) conta.mensal++
      falta.forEach((f) => somar(faltaContagem, f))
    }
    return [
      t(c.nome), t(c.tratamento), ativo(c) ? 'Sim' : 'Não', t(c.cond_nome),
      temCond ? (c.cond_tipo === 'casas' ? 'Casa' : 'Prédio') : '', t(c.torre), t(c.apto), t(c.rua), t(c.numero),
      t(c.bairro), t(c.cidade), t(c.cep), t(c.restricao_horario), t(c.recado_equipe),
      agenda,
      mensal ? `mensal sem dia fixo desde ${dataBr(mensal.inicio)}` : '',
      ps.length, ps.map((p) => `${t(p.nome)} (${t(p.raca_nome) || 'sem raça'}, ${t(p.porte)})`).join(', '),
      cs.length, princ ? t(princ.nome) : '', princ ? whatsapp(princ.whatsapp) : '',
      sim((nfs.get(id) ?? [])[0]?.emite_nf), (enderecos.get(id) ?? []).filter(ativo).length,
      dataBr(c.ult_finalizado), dataBr(c.prox_agendado), Number(c.qtd_finalizados ?? 0),
      falta.join(', '), falta.length ? 'Não' : 'Sim', '', '',
    ]
  })

  // ---------- Pets
  const linhasPets: Celula[][] = [...d.pets]
    .sort((a, b) => ordemCli(a, b) || t(a.nome).localeCompare(t(b.nome), 'pt-BR'))
    .map((p) => {
      const falta: string[] = []
      if (nomeGenerico(p.nome)) falta.push('nome')
      if (!p.raca_id) falta.push('raça')
      if (!p.sexo) falta.push('sexo')
      if (ativo(p)) { conta.pets++; falta.forEach((f) => somar(faltaPetContagem, f)) }
      return [nomeCli(p), condCli(p), t(p.nome), t(p.especie_nome), t(p.raca_nome), t(p.porte),
        p.sexo === 'macho' ? 'Macho' : p.sexo === 'femea' ? 'Fêmea' : '', dataBr(p.nascimento), sim(p.idoso),
        t(p.pelagem), t(p.observacoes), ativo(p) ? 'Sim' : 'Não', falta.join(', '), '', '']
    })

  // ---------- Contatos
  const linhasContatos: Celula[][] = [...d.contatos]
    .sort((a, b) => ordemCli(a, b) || Number(!a.principal_agenda) - Number(!b.principal_agenda) || t(a.nome).localeCompare(t(b.nome), 'pt-BR'))
    .map((x) => [nomeCli(x), condCli(x), t(x.nome), whatsapp(x.whatsapp), QUEM[t(x.quem_e)] ?? '', sim(x.paga), sim(x.agenda),
      sim(x.leva_busca), sim(x.principal_paga), sim(x.principal_agenda), t(x.email), '', ''])

  // ---------- Endereços extras
  const linhasEnderecos: Celula[][] = [...d.enderecos].sort(ordemCli).map((e) => [nomeCli(e), t(e.nome), t(e.cond_nome),
    t(e.torre), t(e.apto), t(e.rua), t(e.numero), t(e.bairro), t(e.cidade), t(e.cep), t(e.recado_equipe),
    ativo(e) ? 'Sim' : 'Não', '', ''])

  // ---------- Agenda fixa
  const linhasFixa: Celula[][] = [...d.agenda_fixa]
    .sort((a, b) => Number(a.dia_semana) - Number(b.dia_semana) || t(a.van_nome).localeCompare(t(b.van_nome)) || Number(a.posicao) - Number(b.posicao))
    .map((r) => [DIAS[Number(r.dia_semana)] ?? '?', t(r.van_nome), Number(r.posicao), nomeCli(r), condCli(r), r.frequencia === 'semanas' ? `a cada ${t(r.intervalo_semanas)} semanas` : t(r.frequencia),
      r.semana_do_mes !== null && r.semana_do_mes !== undefined ? `${SEMANA_MES[Number(r.semana_do_mes)] ?? ''} semana` : '',
      janela(r), dataBr(r.vigencia_inicio), dataBr(r.vigencia_fim), '', ''])

  // ---------- Agendamentos dos próximos 60 dias (já vêm em ordem de data, van e posição)
  const diaSemana = (iso: unknown) => ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'][new Date(`${t(iso).slice(0, 10)}T12:00:00`).getDay()] ?? ''
  const situacao: Record<string, string> = { agendado: 'agendado', em_andamento: 'em andamento', finalizado: 'finalizado' }
  const origem: Record<string, string> = { projetado: 'agenda fixa', encaixe: 'encaixe', manual: 'avulso' }
  const linhasAgendamentos: Celula[][] = d.agendamentos.map((a) => [dataBr(a.data), diaSemana(a.data), t(a.van), Number(a.ordem),
    nomeCli(a), condCli(a), situacao[t(a.situacao)] ?? t(a.situacao), origem[t(a.origem)] ?? t(a.origem), janela(a), t(a.servicos)])

  // ---------- Resumo
  const ordenar = (m: Map<string, number>) => [...m].sort((a, b) => b[1] - a[1]).map(([k, n]): Celula[] => [`   sem ${k}`, n])
  const gerado = new Date(d.gerado_em)
  const resumo: Celula[][] = [
    ['Retrato do app em', Number.isNaN(gerado.getTime()) ? '' : gerado.toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo' })],
    ['Clientes ativos', conta.ativos],
    ['   com cadastro completo', conta.completos],
    ['   com algo faltando', conta.ativos - conta.completos],
    ['   com agenda fixa', conta.fixa],
    ['   mensais sem dia fixo', conta.mensal],
    ['Clientes inativos', clientes.length - conta.ativos],
    ['Pets ativos', conta.pets],
    ['Contatos', conta.contatos],
    ['Endereços extras', d.enderecos.length],
    ['Posições na agenda fixa', d.agenda_fixa.length],
    ['Agendamentos nos próximos 60 dias', d.agendamentos.length],
    ['', ''],
    ['O que mais falta (clientes ativos)', ''],
    ...ordenar(faltaContagem),
    ['', ''],
    ['O que mais falta (pets ativos)', ''],
    ...ordenar(faltaPetContagem),
    ['', ''],
    ['Como usar: cada aba tem as colunas "Conferido (Carlos)" e "Correção (Carlos)".', ''],
    ['"O que falta" só aponta campo vazio; o que está preenchido errado só quem conhece o cliente vê.', ''],
  ]

  return [
    { nome: 'Resumo', colunas: ['Cadastros do app', 'Quantidade'], linhas: resumo },
    { nome: 'Clientes', colunas: ['Cliente', 'Tratamento', 'Ativo', 'Condomínio', 'Casa/Prédio', 'Torre/Quadra', 'Apto/Casa', 'Rua',
      'Número', 'Bairro', 'Cidade', 'CEP', 'Restrição de horário', 'Recado p/ equipe', 'Agenda fixa', 'Mensal',
      'Pets (qtd)', 'Pets', 'Contatos (qtd)', 'Contato principal', 'WhatsApp principal', 'Emite NF', 'Endereços extras',
      'Último atendimento', 'Próximo agendado', 'Atendimentos feitos', 'O que falta', 'Completo?', ...CONFERIR], linhas: linhasClientes },
    { nome: 'Pets', colunas: ['Cliente', 'Condomínio', 'Pet', 'Espécie', 'Raça', 'Porte', 'Sexo', 'Nascimento', 'Idoso', 'Pelagem',
      'Observações', 'Ativo', 'O que falta', ...CONFERIR], linhas: linhasPets },
    { nome: 'Contatos', colunas: ['Cliente', 'Condomínio', 'Contato', 'WhatsApp', 'Quem é', 'Paga', 'Agenda', 'Leva/busca',
      'Principal p/ pagar', 'Principal p/ agendar', 'E-mail', ...CONFERIR], linhas: linhasContatos },
    { nome: 'Endereços extras', colunas: ['Cliente', 'Nome do endereço', 'Condomínio', 'Torre/Quadra', 'Apto/Casa', 'Rua', 'Número',
      'Bairro', 'Cidade', 'CEP', 'Recado p/ equipe', 'Ativo', ...CONFERIR], linhas: linhasEnderecos },
    { nome: 'Agenda fixa', colunas: ['Dia', 'Van', 'Posição', 'Cliente', 'Condomínio', 'Frequência', 'Quinzena / semana', 'Horário',
      'Desde', 'Até', ...CONFERIR], linhas: linhasFixa },
    { nome: 'Agendamentos 60 dias', colunas: ['Data', 'Dia', 'Van', 'Ordem', 'Cliente', 'Condomínio', 'Situação', 'Origem', 'Horário',
      'Serviços'], linhas: linhasAgendamentos },
  ]
}
