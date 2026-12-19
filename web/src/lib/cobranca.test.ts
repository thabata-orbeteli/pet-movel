import { describe, expect, it } from 'vitest'
import { filaDeEnvio, linkWhatsApp, servicosTexto, textoCobranca, type FaturaParaEnvio } from './cobranca'
import { definirEmpresa, nomeEmpresa } from './empresa'

const base = {
  nome: 'Priscila', mes: '2026-11-01',
  dias: [
    { data: '2026-11-03', pets: [{ pet: 'Thor', servicos: ['Banho'], valor: 60 }, { pet: 'Lulu', servicos: ['Banho', 'Tosa higiênica'], valor: 70 }] },
    { data: '2026-11-17', pets: [{ pet: 'Thor', servicos: ['Banho', 'Hidratação', 'Tosa higiênica'], valor: null }] },
  ],
  saldoAnterior: 40, emAberto: 340, chavePix: '19780608000104', link: 'https://app.exemplo/f/abc',
}

describe('texto da cobrança', () => {
  it('modelo da Thábata (R67): uma linha por pet e dia com o valor', () => {
    expect(textoCobranca(base)).toBe(
      'Olá, Priscila!\n*Fechamento de Novembro*\n\n' +
      '- 03/11 - Thor (banho) - R$ 60,00\n' +
      '- 03/11 - Lulu (banho com higiênica) - R$ 70,00\n' +
      '- 17/11 - Thor (banho com hidratação, higiênica) - a confirmar\n\n' +
      'Saldo de outubro: R$ 40,00\n\n' +
      'Total: R$ 340,00\n\n' +
      'PIX - CNPJ: 19780608000104\n' +
      'Detalhes e Pix copia e cola: https://app.exemplo/f/abc\n\n' +
      'Por gentileza, caso seja transferência via PIX, enviar comprovante.\n\n' +
      'Grato,\n' +
      '*Studio Pet Móvel*',
    )
  })
  it('assina com o nome da empresa do banco (U40); ao sair volta ao padrão', () => {
    definirEmpresa({ nome: 'Banho Sobre Rodas', razao_social: null })
    try {
      expect(textoCobranca(base).endsWith('Grato,\n*Banho Sobre Rodas*')).toBe(true)
      expect(JSON.parse(localStorage.getItem('pet-movel-empresa') ?? '{}').nome).toBe('Banho Sobre Rodas')
    } finally {
      definirEmpresa(null)
    }
    expect(nomeEmpresa()).toBe('Studio Pet Móvel')
    expect(localStorage.getItem('pet-movel-empresa')).toBeNull()
  })
  it('serviços: o primeiro e os outros com "com"', () => {
    expect(servicosTexto(['Tosa higiênica'])).toBe('tosa higiênica')
    expect(servicosTexto(['Banho', 'Tosa da raça'])).toBe('banho com tosa da raça')
  })
  it('ajustes à mão entram como linhas antes do total (S09)', () => {
    const t = textoCobranca({ ...base, ajustes: [{ motivo: 'Saldo de dezembro', valor: 150 }, { motivo: 'Desconto', valor: -10 }] })
    expect(t).toContain('- Saldo de dezembro - R$ 150,00\n- Desconto - − R$ 10,00')
  })

  it('sem saldo anterior a linha some; crédito aparece como crédito', () => {
    expect(textoCobranca({ ...base, saldoAnterior: 0 })).not.toContain('Saldo de')
    expect(textoCobranca({ ...base, mes: '2027-01-01', saldoAnterior: -15 })).toContain('Crédito de dezembro: R$ 15,00')
  })
  it('link do WhatsApp', () => {
    expect(linkWhatsApp('+55 11 98888-7777', 'Oi, tudo?')).toBe('https://wa.me/5511988887777?text=Oi%2C%20tudo%3F')
  })
})

const f = (x: Partial<FaturaParaEnvio> & { id: string }): FaturaParaEnvio => ({
  clienteId: x.id, cliente: `Cliente ${x.id}`, mes: '2026-11-01', emAberto: 100, bloqueada: false, semPreco: 0, enviada: false, reenviar: false,
  pagador: { nome: 'P', whatsapp: '+5511988887777' }, ...x,
})

describe('fila de envio', () => {
  it('só quem deve, não bloqueada, ainda não enviada (ou a reenviar); sem pagador vai para pendências', () => {
    const { fila, pendencias } = filaDeEnvio([
      f({ id: 'a' }),
      f({ id: 'paga', emAberto: 0 }),
      f({ id: 'credito', emAberto: -10 }),
      f({ id: 'bloq', bloqueada: true }),
      f({ id: 'enviada', enviada: true }),
      f({ id: 'reenviar', enviada: true, reenviar: true }),
      f({ id: 'sem', pagador: null }),
    ])
    expect(fila.map((x) => x.id)).toEqual(['a', 'reenviar'])
    expect(pendencias.map((p) => [p.fatura.id, p.motivo])).toEqual([['sem', 'sem contato pagador principal com WhatsApp']])
  })
  it('serviço sem preço vai para as pendências com link para a fatura, mesmo com total zerado (R51)', () => {
    const { fila, pendencias } = filaDeEnvio([
      f({ id: 'a' }),
      f({ id: 'semprec', semPreco: 1 }),
      f({ id: 'zerada', semPreco: 2, emAberto: 0 }),
      f({ id: 'enviada', semPreco: 1, enviada: true }),
    ])
    expect(fila.map((x) => x.id)).toEqual(['a'])
    expect(pendencias.map((p) => [p.fatura.id, p.motivo, p.link])).toEqual([
      ['semprec', 'serviço sem preço: preencha o valor', '/admin/faturas/semprec'],
      ['zerada', 'serviço sem preço: preencha o valor', '/admin/faturas/zerada'],
    ])
  })
  it('cliente de parceiro (Adriano) fica fora da fila e das pendências (Thábata 19/12)', () => {
    const { fila, pendencias, deParceiro } = filaDeEnvio([
      f({ id: 'a' }),
      f({ id: 'adr', parceiro: 'Adriano' }),
      f({ id: 'adr2', parceiro: 'Adriano', pagador: null, semPreco: 1 }),
    ])
    expect(fila.map((x) => x.id)).toEqual(['a'])
    expect(pendencias).toEqual([])
    expect(deParceiro.map((x) => x.id)).toEqual(['adr', 'adr2'])
  })
  it('só a fatura mais recente de cada cliente', () => {
    const { fila } = filaDeEnvio([
      f({ id: 'out', clienteId: 'c', mes: '2026-10-01', emAberto: 50 }),
      f({ id: 'nov', clienteId: 'c', mes: '2026-11-01', emAberto: 150 }),
    ])
    expect(fila.map((x) => x.id)).toEqual(['nov'])
  })
})
