import { somarDias } from './planejamento'
import { describe, expect, it } from 'vitest'
import {
  textoPadrao, dataCurta, diaDaSemana, diaDosLembretes, juntarComE, linkWhatsApp, montarLembretes, montarTexto, temWhatsApp,
  type AtendimentoLembrete, type ItemLembrete,
} from './lembretes'

const thor = { id: 'p1', nome: 'Thor', sexo: 'macho' as const }
const lulu = { id: 'p2', nome: 'Lulu', sexo: 'femea' as const }
const item = (pet: ItemLembrete['pet'], servico: string): ItemLembrete => ({ pet, servico: { nome: servico } })
const base = { contatoNome: 'Priscila Souza', data: '2026-12-08', janelaInicio: '09:00:00', janelaFim: '10:00:00', hoje: '2026-12-07' }

describe('datas', () => {
  it('dia da semana por extenso e data curta', () => {
    expect(diaDaSemana('2026-12-08')).toBe('terça-feira')
    expect(diaDaSemana('2026-12-06')).toBe('domingo')
    expect(dataCurta('2026-12-08')).toBe('08/12')
  })
  it('junta com vírgula e "e"', () => {
    expect(juntarComE(['a'])).toBe('a')
    expect(juntarComE(['a', 'b'])).toBe('a e b')
    expect(juntarComE(['a', 'b', 'c'])).toBe('a, b e c')
  })
})

describe('montarTexto', () => {
  it('um pet macho', () => {
    expect(montarTexto({ ...base, itens: [item(thor, 'Banho')] })).toBe(
      'Boa tarde, Priscila! Amanhã, terça-feira (08/12), o Studio Pet Móvel vai até você para o banho do Thor, no período da manhã. ' +
        'Se precisar remarcar, é só responder aqui.',
    )
  })
  it('uma pet fêmea, com dois serviços', () => {
    const t = montarTexto({ ...base, itens: [item(lulu, 'Banho'), item(lulu, 'Hidratação')] })
    expect(t).toContain('para o banho e hidratação da Lulu, no período da manhã.')
  })
  it('pet sem sexo usa "do"', () => {
    expect(montarTexto({ ...base, itens: [item({ ...thor, sexo: null }, 'Tosa')] })).toContain('para o tosa do Thor,')
  })
  it('dois pets com o mesmo serviço', () => {
    expect(montarTexto({ ...base, itens: [item(thor, 'Banho'), item(lulu, 'Banho')] })).toContain(
      'para o banho do Thor e da Lulu, no período',
    )
  })
  it('serviços diferentes por pet', () => {
    const t = montarTexto({ ...base, itens: [item(thor, 'Banho'), item(lulu, 'Banho'), item(lulu, 'Tosa da raça')] })
    expect(t).toContain('para o banho do Thor e banho e tosa da raça da Lulu, no período da manhã.')
    expect(t).not.toContain('  ')
  })
  it('não repete o mesmo item', () => {
    expect(montarTexto({ ...base, itens: [item(thor, 'Banho'), item(thor, 'Banho')] })).toContain('para o banho do Thor,')
  })
  it('sem janela: "ao longo do dia", sem espaço nem vírgula sobrando', () => {
    const t = montarTexto({ ...base, janelaInicio: null, janelaFim: null, itens: [item(thor, 'Banho')] })
    expect(t).toContain('para o banho do Thor, ao longo do dia. Se precisar')
    expect(t).not.toContain('entre')
  })
  it('janela incompleta conta como sem janela', () => {
    expect(montarTexto({ ...base, janelaFim: null, itens: [item(thor, 'Banho')] })).toContain('ao longo do dia')
  })
  it('período: antes do meio-dia é manhã, do meio-dia em diante é tarde', () => {
    const t = (janelaInicio: string, janelaFim: string) => montarTexto({ ...base, janelaInicio, janelaFim, itens: [item(thor, 'Banho')] })
    expect(t('11:30:00', '12:30:00')).toContain('do Thor, no período da manhã.')
    expect(t('12:00:00', '13:00:00')).toContain('do Thor, no período da tarde.')
    expect(t('15:00:00', '16:00:00')).toContain('do Thor, no período da tarde.')
  })
  it('"Amanhã" só quando é o dia seguinte ao de hoje', () => {
    const itens = [item(thor, 'Banho')]
    expect(montarTexto({ ...base, hoje: '2026-12-05', itens })).toContain('Boa tarde, Priscila! Na terça-feira (08/12), o Studio')
    expect(montarTexto({ ...base, data: '2026-12-12', itens })).toContain('! No sábado (12/12), o')
    const outro = { ...base, hoje: '2026-12-05', itens }
    expect(montarTexto({ ...outro, modelo: 'Oi! Passamos amanhã. Até amanhã!' })).toBe('Oi! Passamos na terça-feira (08/12). Até terça-feira (08/12)!')
  })
  it('meia hora, no texto próprio com horários', () => {
    const t = montarTexto({ ...base, modelo: 'entre {início} e {fim}.', janelaInicio: '09:30:00', janelaFim: '10:30:00', itens: [item(thor, 'Banho')] })
    expect(t).toContain('entre 9h30 e 10h30.')
  })
  it('texto próprio da empresa, com os mesmos marcadores', () => {
    const modelo = 'Oi {nome}, {dia} {data}: {serviço} {do/da} {pet(s)} das {início} às {fim}.'
    expect(montarTexto({ ...base, modelo, itens: [item(lulu, 'Banho')] })).toBe('Oi Priscila, terça-feira 08/12: banho da Lulu das 9h às 10h.')
  })
  it('texto próprio sem janela e com marcador desconhecido', () => {
    const modelo = 'Olá {nome} {xyz}! {início}-{fim} {serviço}'
    expect(montarTexto({ ...base, modelo, janelaInicio: null, janelaFim: null, itens: [item(thor, 'Banho')] })).toBe(
      'Olá Priscila {xyz}! - banho',
    )
  })
  it('modelo vazio ou em branco usa o padrão', () => {
    const itens = [item(thor, 'Banho')]
    expect(montarTexto({ ...base, modelo: '  ', itens })).toBe(montarTexto({ ...base, modelo: null, itens }))
    expect(textoPadrao()).toContain('{do/da}')
  })
})

describe('link do WhatsApp', () => {
  it('só dígitos e texto codificado', () => {
    expect(linkWhatsApp('+5511999998888', 'Oi, Ana!\nGrato & até já')).toBe(
      'https://wa.me/5511999998888?text=Oi%2C%20Ana!%0AGrato%20%26%20at%C3%A9%20j%C3%A1',
    )
  })
  it('reconhece WhatsApp utilizável', () => {
    expect(temWhatsApp('+5511999998888')).toBe(true)
    expect(temWhatsApp('')).toBe(false)
    expect(temWhatsApp(null)).toBe(false)
    expect(temWhatsApp('123')).toBe(false)
  })
})

describe('montarLembretes', () => {
  const vans = [{ id: 'v1', nome: 'Van 1' }, { id: 'v2', nome: 'Van 2' }]
  const contatos: AtendimentoLembrete["cliente"]["contatos"] = [{ nome: 'Priscila Souza', whatsapp: '+5511999998888', principal_agenda: true }]
  const at = (o: Partial<AtendimentoLembrete> & { id: string }, clienteId = 'c1', cont = contatos): AtendimentoLembrete => ({
    van_id: 'v1', ordem: 1, situacao: 'agendado', janela_inicio: '09:00:00', janela_fim: '10:00:00',
    cliente: { id: clienteId, nome: `Cliente ${clienteId}`, contatos: cont },
    itens: [item(thor, 'Banho')],
    ...o,
  })

  it('ordena pelas vans, ignora cancelado e separa as pendências', () => {
    const { lembretes, pendencias } = montarLembretes('2026-12-08', vans, [
      at({ id: 'a3', van_id: 'v2', ordem: 1 }, 'c3'),
      at({ id: 'a1', ordem: 2 }, 'c1'),
      at({ id: 'a2', ordem: 1 }, 'c2', [{ nome: 'Zé', whatsapp: null, principal_agenda: true }]),
      at({ id: 'a4', ordem: 3, situacao: 'cancelado' }, 'c4'),
      at({ id: 'a5', ordem: 4 }, 'c5', [{ nome: 'Ana', whatsapp: '+5511988887777', principal_agenda: false }]),
    ], null)
    expect(lembretes.map((l) => l.clienteId)).toEqual(['c1', 'c3'])
    expect(lembretes[0]).toMatchObject({ vanNome: 'Van 1', whatsapp: '+5511999998888', contatoNome: 'Priscila Souza' })
    expect(pendencias).toEqual([
      { clienteId: 'c2', clienteNome: 'Cliente c2', motivo: 'sem contato de agenda' },
      { clienteId: 'c5', clienteNome: 'Cliente c5', motivo: 'sem contato de agenda' },
    ])
  })

  it('junta dois atendimentos do mesmo cliente no dia', () => {
    const { lembretes } = montarLembretes('2026-12-08', vans, [
      at({ id: 'a1', ordem: 1, janela_inicio: '10:00:00', janela_fim: '11:00:00', itens: [item(thor, 'Banho')] }),
      at({ id: 'a2', ordem: 2, janela_inicio: '09:00:00', janela_fim: '10:00:00', itens: [item(lulu, 'Banho')] }),
    ], null)
    expect(lembretes).toHaveLength(1)
    expect(lembretes[0].texto).toContain('para o banho do Thor e da Lulu, no período da manhã.')
  })

  it('dois atendimentos, um de manhã e um à tarde', () => {
    const { lembretes } = montarLembretes('2026-12-08', vans, [
      at({ id: 'a1' }),
      at({ id: 'a2', ordem: 2, janela_inicio: '14:00:00', janela_fim: '15:00:00', itens: [item(lulu, 'Banho')] }),
    ], null, '2026-12-07')
    expect(lembretes[0].texto).toContain('da Lulu, de manhã e à tarde.')
  })

  it('usa o texto da empresa', () => {
    const { lembretes } = montarLembretes('2026-12-08', vans, [at({ id: 'a1' })], 'Oi {nome}!')
    expect(lembretes[0].texto).toBe('Oi Priscila!')
  })
})

describe('dia dos lembretes (R28)', () => {
  // 05/12/2026 é sábado
  it('sábado abre a segunda', () => {
    expect(diaDosLembretes('2026-12-05', ['2026-12-07', '2026-12-08'], somarDias)).toBe('2026-12-07')
  })
  it('dia de semana abre o dia seguinte', () => {
    expect(diaDosLembretes('2026-12-07', ['2026-12-08', '2026-12-09'], somarDias)).toBe('2026-12-08')
  })
  it('procura até 3 dias à frente; sem atendimento, o dia seguinte', () => {
    expect(diaDosLembretes('2026-12-04', ['2026-12-07'], somarDias)).toBe('2026-12-07')
    expect(diaDosLembretes('2026-12-04', ['2026-12-08'], somarDias)).toBe('2026-12-05')
    expect(diaDosLembretes('2026-12-05', [], somarDias)).toBe('2026-12-06')
  })
})
