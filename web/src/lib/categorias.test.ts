import { describe, expect, it } from 'vitest'
import { acharCategoria, agruparPorGrupo, separarGrupo } from './categorias'

describe('categorias em grupos (D-162)', () => {
  const cats = [
    { id: 'a', nome: 'Manutenção', rotulo: 'Vans › Manutenção' },
    { id: 'b', nome: 'Manutenção', rotulo: 'Gerador › Manutenção' },
    { id: 'c', nome: 'Estacionamento', rotulo: 'Vans › Estacionamento' },
  ]
  it('acha pelo rótulo, sem acento nem maiúscula; pelo nome só se não repete', () => {
    expect(acharCategoria('gerador > manutencao', cats)?.id).toBe('b')
    expect(acharCategoria('ESTACIONAMENTO', cats)?.id).toBe('c')
    expect(acharCategoria('Manutenção', cats)).toBeUndefined()
    expect(acharCategoria('', cats)).toBeUndefined()
  })
  it('separa o grupo do nome ao criar', () => {
    expect(separarGrupo('Vans › Pneus')).toEqual({ grupo: 'Vans', nome: 'Pneus' })
    expect(separarGrupo('Vans > Pneus')).toEqual({ grupo: 'Vans', nome: 'Pneus' })
    expect(separarGrupo('Pneus')).toEqual({ grupo: null, nome: 'Pneus' })
  })
  it('junta as linhas do relatório por grupo', () => {
    const g = agruparPorGrupo([{ categoria: 'Vans › Manutenção', valor: 10 }, { categoria: 'Prestadores', valor: 5 },
      { categoria: 'Vans › Combustível', valor: 3 }])
    expect(g.map((x) => [x.grupo, x.itens.map((i) => i.nome)])).toEqual([['Vans', ['Manutenção', 'Combustível']], ['Prestadores', ['Prestadores']]])
  })
})
