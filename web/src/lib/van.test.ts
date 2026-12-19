import { describe, expect, it } from 'vitest'
import { aplicarPendentes, podeMandarDescer, esperaAtual, esperaDestacada, proximoToque, andamento, contatosDoCliente, endereco, janela, linkGps, linkMaps, linkWaze, paradas, petsDoAtendimento, unidade,
  type AtendimentoVan, type ClienteVan } from './van'

const cond = (id: string) => ({ id, nome: `Cond ${id}`, rua: 'Rua A', numero: '10', bairro: 'Centro', cidade: 'Santo André' })
const cliente = (id: string, condId: string | null): ClienteVan => ({
  id, nome: `Cliente ${id}`, torre: condId ? '1' : null, apto: condId ? '22' : null,
  rua: condId ? null : 'Rua das Flores', numero: condId ? null : '88', bairro: condId ? null : 'Jardim', cidade: condId ? null : 'Santo André',
  restricao_horario: null, recado_equipe: null, condominio: condId ? cond(condId) : null,
})
const at = (id: string, ordem: number, condId: string | null, situacao: AtendimentoVan['situacao'] = 'agendado'): AtendimentoVan => ({
  id, ordem, situacao, janela_inicio: null, janela_fim: null, hora_no_local: null, hora_iniciado: null,
  hora_finalizado: null, hora_entregue: null, cliente: cliente(`c${id}`, condId), itens: [],
})

describe('regras do app da van', () => {
  it('paradas: mesmo condomínio seguido junta; casa sozinha; cancelado não separa nem conta (igual ao banco)', () => {
    const lista = [at('A', 1, 'X'), at('B', 2, 'X'), at('C', 3, null), at('D', 4, 'X'), at('E', 5, 'X', 'cancelado'),
      at('F', 6, 'X'), at('G', 7, 'Y'), at('H', 8, null), at('I', 9, null)]
    const p = paradas(lista)
    expect(['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I'].map((k) => p.get(k) ?? '-')).toEqual([1, 1, 2, 3, '-', 3, 4, 5, 6])
  })

  it('endereço do condomínio ou da casa, com torre e apto', () => {
    expect(endereco(cliente('1', 'X'))).toBe('Rua A, 10 · Centro · Santo André')
    expect(unidade(cliente('1', 'X'))).toBe('Torre 1 · Apto 22')
    expect(endereco(cliente('2', null))).toBe('Rua das Flores, 88 · Jardim · Santo André')
    expect(unidade(cliente('2', null))).toBeNull()
    expect(linkWaze(cliente('2', null))).toBe('https://waze.com/ul?q=Rua%20das%20Flores%2C%2088%2C%20Jardim%2C%20Santo%20Andr%C3%A9&navigate=yes')
    expect(linkMaps(cliente('1', 'X'))).toContain('query=Rua%20A%2C%2010%2C%20Centro')
    // um botão só de GPS: Android pergunta o app; iPhone abre o Mapas; computador, o Google Maps
    expect(linkGps(cliente('1', 'X'), 'Mozilla/5.0 (Linux; Android 13)')).toMatch(/^geo:0,0\?q=Rua%20A%2C%2010%2C%20Centro/)
    expect(linkGps(cliente('1', 'X'), 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0)')).toContain('maps.apple.com/?q=Rua%20A')
    expect(linkGps(cliente('1', 'X'), 'Mozilla/5.0 (Windows NT 10.0)')).toContain('google.com/maps')
  })

  it('janela sem segundos; contatos com o principal primeiro; pets agrupados', () => {
    expect(janela({ janela_inicio: '09:00:00', janela_fim: '11:30:00' })).toBe('09:00 às 11:30')
    expect(janela({ janela_inicio: null, janela_fim: null })).toBeNull()
    const contatos = [
      { cliente_id: 'c1', nome: 'Zé', quem_e: 'portaria', principal: false },
      { cliente_id: 'c1', nome: 'Ana', quem_e: 'dono', principal: true },
      { cliente_id: 'c2', nome: 'Bia', quem_e: null, principal: true },
    ]
    expect(contatosDoCliente(contatos, 'c1').map((c) => c.nome)).toEqual(['Ana', 'Zé'])
    const a = at('A', 1, null)
    a.itens = [
      { id: 'i1', pet_id: 'p2', feito: null, g: false, origem: 'agendado', pet: { nome: 'Toby', observacoes: null, raca: null }, servico: { nome: 'Banho' } },
      { id: 'i2', pet_id: 'p1', feito: null, g: false, origem: 'agendado', pet: { nome: 'Luna', observacoes: 'Medo do secador', raca: { nome: 'Poodle' } }, servico: { nome: 'Banho' } },
      { id: 'i3', pet_id: 'p1', feito: null, g: false, origem: 'agendado', pet: { nome: 'Luna', observacoes: 'Medo do secador', raca: { nome: 'Poodle' } }, servico: { nome: 'Tosa da raça' } },
    ]
    expect(petsDoAtendimento(a)).toEqual([
      { petId: 'p1', nome: 'Luna', raca: 'Poodle', observacoes: 'Medo do secador', notaEquipe: null, idoso: false, servicos: ['Banho', 'Tosa da raça'] },
      { petId: 'p2', nome: 'Toby', raca: null, observacoes: null, notaEquipe: null, idoso: false, servicos: ['Banho'] },
    ])
    // U66: idoso marcado ou pela idade (8 anos)
    a.itens[0].pet = { nome: 'Toby', observacoes: null, raca: null, idoso: false, nascimento: '2010-01-01' }
    a.itens[1].pet = { nome: 'Luna', observacoes: null, raca: null, idoso: true, nascimento: null }
    expect(petsDoAtendimento(a, new Date(2026, 11, 15)).map((p) => [p.nome, p.idoso])).toEqual([['Luna', true], ['Toby', true]])
  })

  it('andamento em palavras', () => {
    expect(andamento(at('A', 1, null, 'cancelado'))).toBe('Cancelado')
    expect(andamento(at('A', 1, null))).toBe('A fazer')
    expect(andamento({ ...at('A', 1, null), hora_no_local: '2026-12-03T12:05:00Z' })).toBe('No local 09:05')
  })
})

describe('toques', () => {
  it('próximo toque e esperas', () => {
    const a = at('A', 1, null)
    // Thábata 19/12: só Iniciar e Finalizar ("No local" e "Entregue" escondidos)
    expect(proximoToque(a)).toBe('iniciado')
    expect(proximoToque({ ...a, hora_no_local: 'x' })).toBe('iniciado') // dado antigo com No local
    expect(esperaAtual({ ...a, hora_no_local: 'x' })).toBe('Cliente não trouxe o pet')
    expect(proximoToque({ ...a, hora_iniciado: 'x' })).toBe('finalizado')
    expect(esperaAtual({ ...a, hora_iniciado: 'x' })).toBeNull()
    expect(proximoToque({ ...a, situacao: 'finalizado', hora_finalizado: 'x' })).toBeNull()
    expect(esperaAtual({ ...a, situacao: 'finalizado', hora_finalizado: 'x' })).toBe('Cliente não veio buscar')
    expect(esperaDestacada({ ...a, situacao: 'finalizado', hora_finalizado: 'x' })).toBe(false)
    expect(esperaDestacada({ ...a, hora_no_local: 'x' })).toBe(true)
    expect(proximoToque({ ...a, hora_entregue: 'x' })).toBeNull()
    expect(proximoToque({ ...a, situacao: 'cancelado' })).toBeNull()
  })

  it('o que ainda não chegou ao banco aparece na lista; hora do banco não é trocada', () => {
    const lista = [at('A', 1, 'X'), at('B', 2, 'X'), at('C', 3, null), { ...at('D', 4, null), hora_iniciado: 'banco' }]
    const { atendimentos, aEnviar } = aplicarPendentes(lista, [
      { funcao: 'registrar_evento', args: { p_atendimento: 'A', p_tipo: 'no_local', p_hora_celular: 'h1' } },
      { funcao: 'registrar_evento', args: { p_atendimento: 'D', p_tipo: 'iniciado', p_hora_celular: 'h2' } },
      { funcao: 'finalizar_atendimento', args: { p_atendimento: 'C', p_hora_celular: 'h3' } },
    ])
    expect(atendimentos.map((a) => [a.id, a.hora_no_local, a.hora_iniciado, a.situacao])).toEqual([
      ['A', 'h1', null, 'em_andamento'], ['B', 'h1', null, 'em_andamento'],
      ['C', null, null, 'finalizado'], ['D', null, 'banco', 'em_andamento'],
    ])
    expect(atendimentos[2].hora_finalizado).toBe('h3')
    expect([...aEnviar].sort()).toEqual(['A', 'C', 'D'])
    expect(lista[0].hora_no_local).toBeNull() // não muda a lista original
  })

  it('U54: condomínio de casas: cada cliente é uma parada, "No local" só nele e rótulos Quadra/Casa', () => {
    const casas = (a: AtendimentoVan): AtendimentoVan =>
      ({ ...a, cliente: { ...a.cliente, condominio: { ...a.cliente.condominio!, tipo: 'casas' } } })
    const lista = [casas(at('A', 1, 'X')), casas(at('B', 2, 'X')), at('C', 3, 'Y'), at('D', 4, 'Y')]
    const p = paradas(lista)
    expect(['A', 'B', 'C', 'D'].map((k) => p.get(k))).toEqual([1, 2, 3, 3])
    const { atendimentos } = aplicarPendentes(lista, [
      { funcao: 'registrar_evento', args: { p_atendimento: 'A', p_tipo: 'no_local', p_hora_celular: 'h1' } },
    ])
    expect(atendimentos.map((a) => a.hora_no_local)).toEqual(['h1', null, null, null])
    expect(unidade(lista[0].cliente)).toBe('Quadra 1 · Casa 22')
    expect(unidade(lista[2].cliente)).toBe('Torre 1 · Apto 22')
  })
})

describe('pode mandar descer (U48)', () => {
  const base = { id: '1', ordem: 1, situacao: 'agendado' as const, janela_inicio: null, janela_fim: null, hora_no_local: null, hora_iniciado: null,
    hora_finalizado: null, hora_entregue: null, itens: [],
    cliente: { id: 'c', nome: 'A', torre: null, apto: null, rua: null, numero: null, bairro: null, cidade: null, restricao_horario: null, recado_equipe: null, condominio: null } }
  it('só antes do No local, em atendimento não cancelado', () => {
    expect(podeMandarDescer(base)).toBe(true)
    expect(podeMandarDescer({ ...base, hora_no_local: '2026-12-03T12:00:00Z' })).toBe(false)
    expect(podeMandarDescer({ ...base, hora_iniciado: '2026-12-03T12:00:00Z' })).toBe(false)
    expect(podeMandarDescer({ ...base, situacao: 'cancelado' })).toBe(false)
  })
  it('na fila não muda a situação', () => {
    const r = aplicarPendentes([base], [{ funcao: 'registrar_evento', args: { p_atendimento: '1', p_tipo: 'mandar_descer', p_hora_celular: 'h' } }])
    expect(r.atendimentos[0].situacao).toBe('agendado')
    expect(r.aEnviar.has('1')).toBe(true)
  })
})
