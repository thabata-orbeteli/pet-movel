import { describe, expect, it, vi } from 'vitest'
import { avisoFotos, contarFotos, lotesDeFotos, removerEmLotes, textoFotos } from './fotosFaseTestes'

describe('fotos da fase de testes', () => {
  const itens = [
    { bucket: null, fotos: [] },
    { bucket: 'cupons', fotos: Array.from({ length: 250 }, (_, i) => `e/v/${i}.jpg`) },
    { bucket: 'multas', fotos: ['e/m1.jpg', 'e/m1.jpg', 'e/m2.jpg'] },
  ]

  it('conta as fotos e corta em lotes de 100 por bucket, sem repetir caminho', () => {
    expect(contarFotos(itens)).toBe(253)
    const lotes = lotesDeFotos(itens)
    expect(lotes.map((l) => `${l.bucket}:${l.caminhos.length}`)).toEqual(['cupons:100', 'cupons:100', 'cupons:50', 'multas:2'])
  })

  it('erro num lote não para os outros', async () => {
    const remover = vi.fn(async (bucket: string, caminhos: string[]) => {
      if (bucket === 'multas') throw new Error('sem permissão')
      return caminhos.length === 50 ? 49 : caminhos.length
    })
    expect(await removerEmLotes(lotesDeFotos(itens), remover)).toEqual({ removidas: 249, falharam: 3 })
    expect(remover).toHaveBeenCalledTimes(4)
  })

  it('textos', () => {
    expect(textoFotos(0)).toBe('')
    expect(textoFotos(1)).toBe('e 1 foto')
    expect(textoFotos(3)).toBe('e 3 fotos')
    expect(avisoFotos(0)).toBe('')
    expect(avisoFotos(2)).toMatch(/^2 fotos não saíram/)
  })
})
