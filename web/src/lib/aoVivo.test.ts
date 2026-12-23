import { describe, expect, it } from 'vitest'
import { duracao, horaH, montarAoVivo } from './aoVivo'
import type { AtendimentoDia } from './planejamento'

const t = (h: string) => `2026-12-23T${h}:00-03:00`
const em = (h: string) => new Date(t(h)).getTime()
type P = Partial<Omit<AtendimentoDia, 'itens' | 'cliente'>> & { servico?: string; cond?: string; pets?: string[] }
const at = (id: string, ordem: number, { servico = 'banho', cond, pets = [id], ...p }: P = {}) => ({
  id, data: '2026-12-23', van_id: 'v1', ordem, situacao: 'agendado', janela_inicio: null, janela_fim: null,
  hora_no_local: null, hora_iniciado: null, hora_finalizado: null, hora_entregue: null,
  cliente: { nome: `Dono ${id}`, condominio: cond ? { id: cond, nome: 'Swiss' } : null },
  itens: pets.map((n) => ({ id: `${id}${n}`, pet: { id: n, nome: n }, servico: { id: servico, nome: servico }, feito: null })), ...p,
}) as unknown as AtendimentoDia
const feito = (id: string, ordem: number, ini: string, fim: string, p: P = {}) =>
  at(id, ordem, { situacao: 'finalizado', hora_no_local: t(ini), hora_iniciado: t(ini), hora_finalizado: t(fim), hora_entregue: t(fim), ...p })
const montar = (atendimentos: AtendimentoDia[], agora: string, extra = {}) => montarAoVivo({
  data: '2026-12-23', vans: [{ id: 'v1', nome: 'Van 1' }, { id: 'v2', nome: 'Van 2' }], atendimentos, agora: em(agora),
  servicos: [{ id: 'banho', tempo_min: 40, peso_capacidade: 0 }, { id: 'tosa', tempo_min: 80, peso_capacidade: 1 }], ...extra,
})

describe('Ao vivo do Painel (U117)', () => {
  it('hora e duração', () => {
    expect(horaH(em('14:00'))).toBe('14h')
    expect(horaH(em('08:05'))).toBe('8h05')
    expect(duracao(35)).toBe('35 min')
    expect(duracao(80)).toBe('1h20')
  })
  it('entregue, agora e falta, com a hora provável; van sem atendimento some', () => {
    const r = montar([feito('Thor', 1, '09:00', '09:40'), at('Rex', 2, { situacao: 'em_andamento', hora_no_local: t('09:55'), servico: 'tosa' }), at('Mel', 3), at('X', 4, { situacao: 'cancelado' })], '10:00')
    expect(r).toHaveLength(1)
    expect(r[0]).toMatchObject({ entregues: 1, total: 3, selo: { texto: 'no horário' } })
    expect(r[0].paradas.map((p) => [p.cliente, p.estado, p.detalhe])).toEqual([
      ['Dono Thor', 'entregue', '9h40'], ['Dono Rex', 'agora', 'no local 9h55'], ['Dono Mel', 'falta', '11h30'], // 9h55 + 80 min + 15 de deslocamento
    ])
    expect(r[0].paradas.map((p) => p.tosa)).toEqual([false, true, false])
  })
  it('um quadradinho por cliente, com endereço; a conta continua em pets (Thábata 23/12)', () => {
    const r = montar([feito('A', 1, '09:00', '09:40', { pets: ['Rex', 'Mel'], cond: 'c' }), at('B', 2)], '09:45')[0]
    expect(r.paradas).toHaveLength(2)
    expect(r.paradas[0]).toMatchObject({ cliente: 'Swiss · Dono A', pets: 2, servicos: 'Rex: banho; Mel: banho' })
    expect(r).toMatchObject({ entregues: 2, total: 3 })
  })
  it('atrasada: passou da hora de começar o próximo; almoço do ponto não conta', () => {
    const l = [feito('Thor', 1, '09:00', '09:40'), at('Mel', 2)] // Mel prevista para 9h55
    expect(montar(l, '10:30')[0].selo).toEqual({ texto: '35 min atrasada', cor: 'laranja' })
    expect(montar(l, '10:30', { almocos: [{ van_id: 'v1', saida_almoco: t('09:50'), volta_almoco: t('10:20') }] })[0].selo.texto).toBe('no horário')
    expect(montar(l, '10:30', { almocos: [{ van_id: 'v2', saida_almoco: t('09:50'), volta_almoco: t('10:20') }] })[0].selo.texto).toBe('35 min atrasada')
  })
  it('adiantada, terminou e ainda não começou', () => {
    expect(montar([feito('Thor', 1, '09:00', '09:20'), at('Mel', 2)], '09:21')[0].selo.texto).toBe('adiantada 20 min')
    expect(montar([feito('Thor', 1, '09:00', '09:40')], '11:00')[0].selo.texto).toBe('terminou')
    const r = montar([at('Thor', 1, { janela_inicio: '09:00:00' }), at('Mel', 2)], '07:00')[0]
    expect(r.selo.texto).toBe('ainda não começou')
    expect(r.paradas.map((p) => p.detalhe)).toEqual(['9h', '9h55'])
  })
  it('mesmo condomínio não soma deslocamento; janela combinada segura o começo', () => {
    const r = montar([feito('A', 1, '09:00', '09:40', { cond: 'c' }), at('B', 2, { cond: 'c' }), at('C', 3, { janela_inicio: '13:00:00' })], '09:40')[0]
    expect(r.paradas.map((p) => p.detalhe)).toEqual(['9h40', '9h40', '13h'])
  })
  it('finalizado sem "Entregue" é o pet de agora, até a van seguir ou passar meia hora', () => {
    const maya = feito('Maya', 1, '09:00', '09:40', { hora_entregue: null })
    expect(montar([maya, at('Nick', 2)], '09:50')[0].paradas[0]).toMatchObject({ estado: 'agora', detalhe: 'finalizado 9h40' })
    expect(montar([maya, at('Nick', 2)], '10:20')[0].paradas[0].estado).toBe('entregue')
    expect(montar([maya, at('Nick', 2, { situacao: 'em_andamento', hora_iniciado: t('09:50') })], '09:51')[0].paradas[0].estado).toBe('entregue')
  })
  it('fora da ordem: vale a ordem em que a van tocou; pet não feito não conta', () => {
    const b = feito('B', 2, '09:00', '09:40', { pets: ['B', 'C'] })
    b.itens[1].feito = false
    const r = montar([at('A', 1), b], '09:45')[0]
    expect(r.paradas.map((p) => [p.cliente, p.pets])).toEqual([['Dono B', 1], ['Dono A', 1]])
    expect(r).toMatchObject({ entregues: 1, total: 2, selo: { texto: 'no horário' } })
  })
})
