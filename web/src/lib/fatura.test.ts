import { describe, expect, it } from 'vitest'
import { aConferir, linkDaFatura, montarAtendimentos } from './fatura'

describe('fatura do cliente', () => {
  it('só finalizados, só o que conta, com o valor gravado e por data', () => {
    const dias = montarAtendimentos([
      { id: 'a2', data: '2026-11-17', situacao: 'finalizado', itens: [
        { id: 'i3', feito: true, pet: { nome: 'Thor' }, servico: { nome: 'Banho' } },
        { id: 'i4', feito: false, pet: { nome: 'Lulu' }, servico: { nome: 'Tosa' } },
      ] },
      { id: 'a1', data: '2026-11-03', situacao: 'finalizado', itens: [{ id: 'i1', feito: null, pet: { nome: 'Thor' }, servico: { nome: 'Banho' } }] },
      { id: 'a3', data: '2026-11-20', situacao: 'cancelado', itens: [{ id: 'i5', feito: null, pet: { nome: 'Thor' }, servico: { nome: 'Banho' } }] },
    ], new Map([
      ['a1', [{ atendimento_id: 'a1', atendimento_item_id: 'i1', valor: 75, gravado: true, ajustado: false, motivo: null, valor_original: 75 }]],
      ['a2', [{ atendimento_id: 'a2', atendimento_item_id: 'i3', valor: 80, gravado: true, ajustado: true, motivo: 'x', valor_original: 75 }]],
    ]))
    expect(dias).toEqual([
      { atendimentoId: 'a1', data: '2026-11-03', linhas: [{ itemId: 'i1', pet: 'Thor', servico: 'Banho', valor: 75, ajustado: false }] },
      { atendimentoId: 'a2', data: '2026-11-17', linhas: [{ itemId: 'i3', pet: 'Thor', servico: 'Banho', valor: 80, ajustado: true }] },
    ])
  })
  it('a conferir e link', () => {
    expect(aConferir({ conferido_em: null, estornado_em: null })).toBe(true)
    expect(aConferir({ conferido_em: null, estornado_em: '2026-12-01' })).toBe(false)
    expect(linkDaFatura('abc', 'https://app.exemplo/')).toBe('https://app.exemplo/f/abc')
  })
})

describe('Tata 22/12: endereço só de cobrança', () => {
  it('link usa o endereço de cobrança quando configurado; sem ele, o do app', async () => {
    const { linkDaFatura, ehEnderecoCobranca } = await import('./fatura')
    expect(linkDaFatura('abc', 'https://app.studiopetmovel.com.br', 'https://cobranca.studiopetmovel.com.br/')).toBe('https://cobranca.studiopetmovel.com.br/f/abc')
    expect(linkDaFatura('abc', 'https://app.studiopetmovel.com.br/', '')).toBe('https://app.studiopetmovel.com.br/f/abc')
    expect(ehEnderecoCobranca('cobranca.studiopetmovel.com.br', undefined)).toBe(true)
    expect(ehEnderecoCobranca('app.studiopetmovel.com.br', 'https://cobranca.studiopetmovel.com.br')).toBe(false)
  })
})
