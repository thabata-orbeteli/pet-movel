import { describe, expect, it } from 'vitest'
import {
  clienteNoEndereco, mesmaEscolha, nomeDoLocal, resumoEnderecoExtra, validarEnderecoExtra, validarEscolha,
  type EnderecoExtra, type EnderecoExtraNovo,
} from './enderecoCliente'

const cond = { id: 'co1', nome: 'Swiss Park', rua: 'Av. A', numero: '1', bairro: 'Centro', cidade: 'Santo André' }
const cliente = {
  id: 'c1', nome: 'Ana', torre: 'L', apto: '622', rua: null, numero: null, bairro: null, cidade: null,
  empresa_nome: null, recado_equipe: 'interfone 622', condominio: cond as typeof cond | null,
}
const creche = {
  nome: 'Creche', torre: null, apto: null, rua: 'Rua da Creche', numero: '50', bairro: 'Jardim', cidade: 'São Caetano do Sul',
  recado_equipe: 'falar com a recepção', condominio: null,
}

describe('clienteNoEndereco', () => {
  it('sem outro endereço, devolve o cliente como está', () => {
    expect(clienteNoEndereco(cliente, null, null)).toBe(cliente)
  })
  it('outro endereço na rua troca condomínio, rua e recado', () => {
    const c = clienteNoEndereco(cliente, creche, null)
    expect(c.condominio).toBeNull()
    expect([c.torre, c.apto, c.rua, c.numero, c.bairro, c.cidade]).toEqual([null, null, 'Rua da Creche', '50', 'Jardim', 'São Caetano do Sul'])
    expect(c.recado_equipe).toBe('falar com a recepção')
    expect(c.nome).toBe('Ana')
  })
  it('outro endereço em condomínio usa torre e apto dele', () => {
    const c = clienteNoEndereco(cliente, { ...creche, rua: null, torre: '2', apto: '31', condominio: { ...cond, id: 'co2', nome: 'Domo' } }, null)
    expect(c.condominio?.nome).toBe('Domo')
    expect([c.torre, c.apto, c.rua]).toEqual(['2', '31', null])
  })
  it('avulso vira a rua, sem condomínio nem recado', () => {
    const c = clienteNoEndereco(cliente, null, '  Rua X, 10 - Centro ')
    expect(c.condominio).toBeNull()
    expect(c.rua).toBe('Rua X, 10 - Centro')
    expect(c.recado_equipe).toBeNull()
  })
  it('cliente sem o campo de recado (Agenda) não ganha o campo', () => {
    const { recado_equipe: _r, ...semRecado } = cliente
    expect('recado_equipe' in clienteNoEndereco(semRecado, creche, null)).toBe(false)
  })
})

describe('nomeDoLocal e escolha', () => {
  it('nome do lugar', () => {
    expect(nomeDoLocal(null, null)).toBeNull()
    expect(nomeDoLocal({ nome: 'Creche' }, null)).toBe('Creche')
    expect(nomeDoLocal(null, 'Rua X')).toBe('Outro endereço: Rua X')
  })
  it('compara escolhas ignorando espaços', () => {
    expect(mesmaEscolha({ endereco_id: null, endereco_avulso: ' ' }, { endereco_id: null, endereco_avulso: null })).toBe(true)
    expect(mesmaEscolha({ endereco_id: 'e1', endereco_avulso: null }, { endereco_id: null, endereco_avulso: null })).toBe(false)
  })
  it('avulso aberto precisa de texto', () => {
    expect(validarEscolha({ endereco_id: null, endereco_avulso: null }, true)).toMatch(/Escreva/)
    expect(validarEscolha({ endereco_id: null, endereco_avulso: null }, false)).toBeNull()
  })
})

describe('cadastro do outro endereço', () => {
  const base: EnderecoExtraNovo = {
    cliente_id: 'c1', nome: 'Creche', condominio_id: null, torre: null, apto: null, cep: null,
    rua: 'Rua A', numero: '1', bairro: null, cidade: null, recado_equipe: null,
  }
  it('valida nome, nome repetido e endereço', () => {
    expect(validarEnderecoExtra(base, [])).toBeNull()
    expect(validarEnderecoExtra({ ...base, nome: ' ' }, [])).toMatch(/nome/)
    expect(validarEnderecoExtra(base, ['creche'])).toMatch(/já tem/)
    expect(validarEnderecoExtra({ ...base, rua: ' ' }, [])).toMatch(/condomínio ou preencha a rua/)
    expect(validarEnderecoExtra({ ...base, rua: null, condominio_id: 'co1' }, [])).toBeNull()
  })
  it('resumo de uma linha', () => {
    const e: EnderecoExtra = { ...base, id: 'e1', ativo: true, bairro: 'Jardim', cep: '09010000' }
    expect(resumoEnderecoExtra(e)).toBe('Rua A, 1 · Jardim · CEP 09010-000')
    expect(resumoEnderecoExtra({ ...e, condominio_id: 'co1', torre: '2', apto: '31', condominio: { nome: 'Domo', bairro: 'Centro' } }))
      .toBe('Domo · 2 31 · Centro')
  })
})
