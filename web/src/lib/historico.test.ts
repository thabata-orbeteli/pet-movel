import { describe, expect, it } from 'vitest'
import { formatarQuando, formatarValor, montarHistorico, type LinhaLog, type NomesHistorico } from './historico'

const nomes: NomesHistorico = {
  autores: new Map([['u1', 'Carlos']]),
  cadastros: new Map([['p1', 'Rex'], ['k1', 'Maria'], ['s1', 'Banho'], ['c1', 'Vila Verde']]),
}
let seq = 0
const linha = (o: Partial<LinhaLog>): LinhaLog => ({
  id: ++seq, tabela: 'cliente', registro_id: 'cli', operacao: 'UPDATE', campo: null,
  valor_antigo: null, valor_novo: null, usuario_id: 'u1', quando: '2026-12-02T17:05:10.100Z', ...o,
})

describe('formatarQuando', () => {
  it('usa o horário de Brasília', () => {
    expect(formatarQuando('2026-12-02T17:05:00Z')).toBe('02/12/2026 às 14:05')
  })
})

describe('formatarValor', () => {
  it('formata por tipo de campo', () => {
    expect(formatarValor('whatsapp', '+5511999998888', nomes)).toBe('"(11) 99999-8888"')
    expect(formatarValor('cep', '01310100', nomes)).toBe('"01310-100"')
    expect(formatarValor('valor', 80, nomes)).toBe('R$ 80,00')
    expect(formatarValor('paga', true, nomes)).toBe('sim')
    expect(formatarValor('paga', false, nomes)).toBe('não')
    expect(formatarValor('torre', null, nomes)).toBe('vazio')
    expect(formatarValor('forma_cobranca', 'plano', nomes)).toBe('Mensal (fatura)')
    expect(formatarValor('forma_cobranca', 'na_hora', nomes)).toBe('No dia')
  })
  it('traduz ids de cadastros', () => {
    expect(formatarValor('servico_id', '11111111-1111-1111-1111-111111111111', nomes)).toBe('cadastro apagado')
    expect(formatarValor('comissoes_padrao', ['p1'], nomes)).toBe('Rex')
  })
})

describe('montarHistorico', () => {
  it('agrupa campos do mesmo registro, autor e segundo', () => {
    const r = montarHistorico([
      linha({ campo: 'recado_equipe', valor_antigo: 'x', valor_novo: 'y' }),
      linha({ campo: 'torre', valor_antigo: '1', valor_novo: '2' }),
      linha({ campo: 'updated_at', valor_antigo: 'a', valor_novo: 'b' }),
    ], nomes)
    expect(r).toHaveLength(1)
    expect(r[0].frase).toBe('Carlos alterou o Cliente: Recado para a equipe de "x" para "y"; Torre / Quadra de "1" para "2"')
    expect(r[0].quandoTexto).toBe('02/12/2026 às 14:05')
  })

  it('separa segundos diferentes e ordena do mais recente', () => {
    const r = montarHistorico([
      linha({ campo: 'torre', valor_antigo: '1', valor_novo: '2' }),
      linha({ campo: 'apto', valor_antigo: '3', valor_novo: '4', quando: '2026-12-02T17:05:12.000Z' }),
    ], nomes)
    expect(r.map((e) => e.frase)).toEqual([
      'Carlos alterou o Cliente: Apto / Casa de "3" para "4"',
      'Carlos alterou o Cliente: Torre / Quadra de "1" para "2"',
    ])
  })

  it('autor nulo vira Sistema/migração; criar e apagar', () => {
    const r = montarHistorico([
      linha({ operacao: 'INSERT', usuario_id: null, valor_novo: { nome: 'Ana' } }),
      linha({ operacao: 'DELETE', tabela: 'contato', registro_id: 'k9', valor_antigo: { nome: 'Joana' }, quando: '2026-12-03T10:00:00Z' }),
    ], nomes)
    expect(r[0].frase).toBe('Carlos apagou o Contato Joana')
    expect(r[1].frase).toBe('Sistema/migração criou o Cliente')
  })

  it('contato e pet: nome atual, campos amigáveis e booleanos', () => {
    const r = montarHistorico([
      linha({ tabela: 'contato', registro_id: 'k1', campo: 'principal_paga', valor_antigo: false, valor_novo: true }),
      linha({ tabela: 'contato', registro_id: 'k1', campo: 'whatsapp', valor_antigo: '+5511999998888', valor_novo: '+5511988887777' }),
      linha({ tabela: 'pet', registro_id: 'p1', campo: 'observacoes', valor_antigo: null, valor_novo: 'morde', quando: '2026-12-02T18:00:00Z' }),
    ], nomes)
    expect(r[0].frase).toBe('Carlos alterou o Pet Rex: Observações de vazio para "morde"')
    expect(r[1].frase).toBe(
      'Carlos alterou o Contato Maria: Principal de paga de não para sim; WhatsApp de "(11) 99999-8888" para "(11) 98888-7777"',
    )
  })

  it('preço próprio: mostra serviço e valor em reais; ignora UPDATE só de campo técnico', () => {
    const r = montarHistorico([
      linha({ tabela: 'preco_cliente', registro_id: 'pr', operacao: 'INSERT', valor_novo: { servico_id: 's1', valor: 80, pet_id: 'p1', cliente_id: 'cli' } }),
      linha({ tabela: 'preco_cliente', registro_id: 'pr', campo: 'valor', valor_antigo: 80, valor_novo: 90, quando: '2026-12-02T18:00:00Z' }),
      linha({ tabela: 'cliente', campo: 'updated_at', quando: '2026-12-02T19:00:00Z' }),
    ], nomes)
    expect(r.map((e) => e.frase)).toEqual([
      'Carlos alterou o Preço próprio: Valor de R$ 80,00 para R$ 90,00',
      'Carlos criou o Preço próprio de Banho: R$ 80,00 (Rex)',
    ])
  })

  it('completar_endereco aparece como Endereço a completar', () => {
    const r = montarHistorico([linha({ campo: 'completar_endereco', valor_antigo: true, valor_novo: false })], nomes)
    expect(r[0].frase).toBe('Carlos alterou o Cliente: Endereço a completar de sim para não')
  })
})
