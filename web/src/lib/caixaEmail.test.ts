import { describe, expect, it } from 'vitest'
import { inserirResposta } from './caixaEmail'

describe('inserirResposta', () => {
  it('sem cursor, entra antes da assinatura', () => {
    expect(inserirResposta('\n\n-- \nCarlos', 'Oi!', null)).toEqual({ texto: 'Oi!\n\n-- \nCarlos', cursor: 3 })
  })
  it('sem assinatura, vai para o fim numa linha nova', () => {
    expect(inserirResposta('Bom dia,', ' Segue. ', null)).toEqual({ texto: 'Bom dia,\nSegue.', cursor: 15 })
  })
  it('com cursor, entra no lugar do cursor', () => {
    expect(inserirResposta('Bom dia,\n\nAbraço', 'Segue.', 9).texto).toBe('Bom dia,\nSegue.\nAbraço')
  })
})
