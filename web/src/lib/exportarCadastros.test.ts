// @vitest-environment node
import { describe, expect, it } from 'vitest'
import { abasCadastros, dataBr, faltaCliente, whatsapp, type Exportacao } from './exportarCadastros'

const base: Exportacao = {
  gerado_em: '2026-12-19T15:30:00Z',
  clientes: [
    { id: 'c2', nome: 'Bruno', ativo: true, rua: 'Rua A', forma_cobranca: 'na_hora' },
    { id: 'c1', nome: 'Ana', ativo: true, condominio_id: 'x', cond_nome: 'Swiss Park', cond_tipo: 'casas', apto: 'C 10',
      forma_cobranca: 'plano', ult_finalizado: '2026-12-12', prox_agendado: '2026-12-26', qtd_finalizados: 2 },
    { id: 'c3', nome: 'Zé', ativo: false, rua: 'Rua B', numero: '1', bairro: 'Centro', cep: '09750000' },
  ],
  pets: [
    { cliente_id: 'c1', nome: 'Rex', raca_id: 'r', raca_nome: 'Poodle', porte: 'P', sexo: 'macho', ativo: true, especie_nome: 'Cão' },
    { cliente_id: 'c2', nome: 'Pet 1', porte: 'M', ativo: true },
  ],
  contatos: [
    { cliente_id: 'c1', nome: 'Ana', whatsapp: '+5511999998888', paga: true, agenda: true, principal_agenda: true, quem_e: 'dono' },
    { cliente_id: 'c1', nome: 'Filha', whatsapp: '+5511988887777', leva_busca: true, quem_e: 'familiar' },
  ],
  enderecos: [],
  agenda_fixa: [{ cliente_id: 'c1', frequencia: 'quinzenal', quinzena: 'AC', dia_semana: 3, van_nome: 'Van 1', posicao: 2,
    vigencia_inicio: '2026-12-01', janela_inicio: '09:00:00', janela_fim: '11:00:00' }],
  mensais: [{ cliente_id: 'c2', inicio: '2026-12-01', ativo: true }],
  nf: [],
  agendamentos: [{ cliente_id: 'c1', data: '2026-12-23', van: 'Van 1', ordem: 2, situacao: 'agendado', origem: 'projetado', servicos: 'Rex: Banho' }],
}

describe('Baixar todos os cadastros', () => {
  it('formatos', () => {
    expect(dataBr('2026-12-05')).toBe('05/12/2026')
    expect(whatsapp('+5511999998888')).toBe('(11) 99999-8888')
    expect(whatsapp('+5511999998888'.slice(0, 5))).toBe('+5511')
  })

  it('o que falta: casa em condomínio não pede torre; endereço de rua pede número, bairro e CEP', () => {
    expect(faltaCliente(base.clientes[1], [base.pets[0]], [base.contatos[0]])).toEqual([])
    expect(faltaCliente(base.clientes[0], [base.pets[1]], [])).toEqual(['número', 'bairro', 'CEP', 'contato', 'nome do pet', 'raça do pet'])
    expect(faltaCliente({ condominio_id: 'x', cond_tipo: 'predios' }, [], [{ paga: false }])).toEqual(['apto', 'torre', 'quem paga', 'pet'])
  })

  it('abas, ordem dos clientes (ativos por nome, inativos no fim) e contagens', () => {
    const abas = abasCadastros(base)
    expect(abas.map((a) => a.nome)).toEqual(['Resumo', 'Clientes', 'Pets', 'Contatos', 'Endereços extras', 'Agenda fixa', 'Agendamentos 60 dias'])
    const cli = abas[1]
    expect(cli.linhas.map((l) => l[0])).toEqual(['Ana', 'Bruno', 'Zé'])
    const col = (n: string) => cli.colunas.indexOf(n)
    expect(cli.linhas[0][col('Agenda fixa')]).toBe('quinzenal qua Van 1 09:00–11:00')   // U102: sem letras
    expect(cli.linhas[0][col('Contatos (qtd)')]).toBe(2)
    expect(cli.linhas[0][col('WhatsApp principal')]).toBe('(11) 99999-8888')
    expect(cli.linhas[0][col('Completo?')]).toBe('Sim')
    expect(cli.linhas[1][col('Mensal')]).toBe('mensal sem dia fixo desde 01/12/2026')
    const resumo = Object.fromEntries(abas[0].linhas.map((l) => [String(l[0]).trim(), l[1]]))
    expect(resumo['Clientes ativos']).toBe(2)
    expect(resumo['com cadastro completo']).toBe(1)
    expect(resumo['Clientes inativos']).toBe(1)
    expect(resumo['Contatos']).toBe(2)
    expect(abas[3].linhas[0].slice(0, 5)).toEqual(['Ana', 'Swiss Park', 'Ana', '(11) 99999-8888', 'Dono(a)'])
    expect(abas[6].linhas[0].slice(0, 5)).toEqual(['23/12/2026', 'qua', 'Van 1', 2, 'Ana'])
  })
})
