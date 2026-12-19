import { describe, expect, it } from 'vitest'
import { buscaConfere, preferirSobPonteiro, trechoBusca } from './agendaTela'

describe('busca rápida da Agenda', () => {
  it('sem acento, sem maiúscula e cada palavra em algum campo', () => {
    expect(buscaConfere('marcia', ['Vila Assunção · Márcia'])).toBe(true)
    expect(buscaConfere('assuncao thor', ['Vila Assunção · Márcia', 'Thor'])).toBe(true)
    expect(buscaConfere('renata thor', ['Swiss · Márcia', 'Thor'])).toBe(false)
    expect(buscaConfere('  ', ['qualquer'])).toBe(true)
  })

  it('trecho do ilike sem curingas nem separadores', () => {
    expect(trechoBusca(' ana%_,(x) ')).toBe('ana x')
  })
})

describe('arrastar entre vans', () => {
  const reserva = () => [{ id: 'reserva' }]
  it('sem nada sob o ponteiro (teclado), vale o cálculo de sempre', () => {
    expect(preferirSobPonteiro([], reserva)).toEqual([{ id: 'reserva' }])
  })
  it('card sob o ponteiro vence a lista da van; só a van, fica a van', () => {
    expect(preferirSobPonteiro([{ id: 'van:v3' }, { id: 'a9' }], reserva)).toEqual([{ id: 'a9' }])
    expect(preferirSobPonteiro([{ id: 'van:v3' }], reserva)).toEqual([{ id: 'van:v3' }])
  })
})
