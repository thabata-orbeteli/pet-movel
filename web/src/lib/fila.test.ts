import { IDBFactory } from 'fake-indexeddb'
import { describe, expect, it, vi } from 'vitest'
import { Fila, apagarListas, liberarListas, armazemIndexedDB, armazemMemoria, chaveContato, enviarComCupom, erroDefinitivo, espera, guardarLista, lerLista,
  type Armazem, type RespostaBanco } from './fila'

/** Banco falso idempotente pelo p_id; `falhas` simula sem sinal nas próximas N chamadas. */
function bancoFalso() {
  const b = {
    aplicados: [] as string[],
    chamadas: 0,
    falhas: 0,
    erroDefinitivoEm: new Set<string>(),
    async enviar(_funcao: string, args: Record<string, unknown>): Promise<RespostaBanco> {
      b.chamadas++
      if (b.falhas > 0) { b.falhas--; throw new TypeError('Failed to fetch') }
      const id = String(args.p_id)
      if (b.erroDefinitivoEm.has(id)) return { data: null, error: { code: '22023', message: 'Atendimento não encontrado' } }
      if (b.aplicados.includes(id)) return { data: 'repetido', error: null }
      b.aplicados.push(id)
      return { data: 'aplicado', error: null }
    },
  }
  return b
}

type Extra = { sessao?: (forcar: boolean) => boolean; relogio?: { t: number }; usuario?: { id: string | null }; tempoLimiteMs?: number }
function criar(armazem: Armazem, banco = bancoFalso(), opcoes: Extra = {}) {
  const relogio = opcoes.relogio ?? { t: 1_000_000 }
  let n = 0
  const fila = new Fila({
    armazem,
    enviar: (f, a) => banco.enviar(f, a),
    renovarSessao: async (forcar) => (opcoes.sessao ? opcoes.sessao(forcar) : true),
    usuarioAtual: async () => (opcoes.usuario ? opcoes.usuario.id : 'van1'),
    tempoLimiteMs: opcoes.tempoLimiteMs ?? 1000,
    agora: () => relogio.t,
    novoId: () => `id-${++n}-${Math.random().toString(16).slice(2, 6)}`,
    esperaBaseMs: 1000,
    esperaMaxMs: 8000,
  })
  return { fila, banco, relogio }
}

const toque = (atendimento: string, tipo: string) => (id: string, hora: string) =>
  ({ p_id: id, p_atendimento: atendimento, p_tipo: tipo, p_hora_celular: hora })

describe('fila offline da van', () => {
  it('guarda id e hora do celular em cada ação', async () => {
    const { fila, relogio } = criar(armazemMemoria())
    const a = await fila.adicionar('registrar_evento', toque('a1', 'no_local'))
    expect(a.args.p_id).toBe(a.id)
    expect(a.args.p_hora_celular).toBe(new Date(relogio.t).toISOString())
    expect(a.situacao).toBe('a_enviar')
  })

  it('reenvio não duplica: sem sinal guarda, depois entrega uma vez; "repetido" também sai da fila', async () => {
    const { fila, banco, relogio } = criar(armazemMemoria())
    await fila.adicionar('registrar_evento', toque('a1', 'no_local'))
    banco.falhas = 1
    await fila.processar()
    expect(await fila.listar()).toHaveLength(1)
    expect((await fila.listar())[0].tentativas).toBe(1)
    relogio.t += 1000
    await fila.processar()
    expect(await fila.listar()).toHaveLength(0)
    expect(banco.aplicados).toHaveLength(1)
    // a resposta se perdeu mas o banco já tinha gravado: reenviar o mesmo id é "repetido" e sai da fila
    const { fila: f2 } = criar(armazemMemoria(), banco)
    await f2.adicionar('registrar_evento', () => ({ p_id: banco.aplicados[0] }))
    await f2.processar()
    expect(await f2.listar()).toHaveLength(0)
    expect(banco.aplicados).toHaveLength(1)
  })

  it('ordem mantida: a primeira que falha segura as seguintes', async () => {
    const { fila, banco, relogio } = criar(armazemMemoria())
    const a = await fila.adicionar('registrar_evento', toque('a1', 'no_local'))
    const b = await fila.adicionar('registrar_evento', toque('a1', 'iniciado'))
    const c = await fila.adicionar('finalizar_atendimento', toque('a1', 'finalizado'))
    banco.falhas = 1
    await fila.processar()
    expect(banco.aplicados).toEqual([])
    relogio.t += 500
    await fila.processar()
    expect(banco.chamadas).toBe(1) // ainda esperando: não pula para as seguintes
    relogio.t += 500
    await fila.processar()
    expect(banco.aplicados).toEqual([a.id, b.id, c.id])
  })

  it('espera crescente entre tentativas, até o máximo', () => {
    expect([1, 2, 3, 4, 5, 9].map((t) => espera(t, 1000, 8000))).toEqual([1000, 2000, 4000, 8000, 8000, 8000])
  })

  it('erro definitivo fica visível com a mensagem em português e as seguintes continuam', async () => {
    const { fila, banco } = criar(armazemMemoria())
    const a = await fila.adicionar('registrar_evento', toque('a1', 'no_local'))
    const b = await fila.adicionar('registrar_evento', toque('a2', 'no_local'))
    banco.erroDefinitivoEm.add(a.id)
    await fila.processar()
    const resto = await fila.listar()
    expect(resto).toHaveLength(1)
    expect(resto[0]).toMatchObject({ id: a.id, situacao: 'erro', erro: 'Atendimento não encontrado' })
    expect(banco.aplicados).toEqual([b.id])
    // tentar de novo depois de o Carlos corrigir
    banco.erroDefinitivoEm.clear()
    await fila.tentarDeNovo(a.id)
    await fila.processar()
    expect(await fila.listar()).toHaveLength(0)
  })

  it('só apaga sem confirmação do banco quando a equipe descarta uma ação com erro', async () => {
    const { fila, banco } = criar(armazemMemoria())
    const a = await fila.adicionar('registrar_evento', toque('a1', 'no_local'))
    await fila.descartar(a.id)
    expect(await fila.listar()).toHaveLength(1) // a enviar: não descarta
    banco.erroDefinitivoEm.add(a.id)
    await fila.processar()
    await fila.descartar(a.id)
    expect(await fila.listar()).toHaveLength(0)
  })

  it('sessão expirada não perde ações: espera o login e depois envia', async () => {
    let logado = false
    const { fila, banco } = criar(armazemMemoria(), bancoFalso(), { sessao: () => logado })
    await fila.adicionar('registrar_evento', toque('a1', 'no_local'))
    await fila.processar()
    expect(banco.chamadas).toBe(0)
    expect(await fila.listar()).toHaveLength(1)
    logado = true
    await fila.processar()
    expect(banco.aplicados).toHaveLength(1)
  })

  it('sem permissão (sessão a renovar) espera em vez de virar erro definitivo', () => {
    expect(erroDefinitivo({ code: '42501', message: 'Sem permissão' })).toBe(false)
    expect(erroDefinitivo({ message: 'Failed to fetch', name: 'TypeError' })).toBe(false)
    expect(erroDefinitivo({ code: 'PGRST301', message: 'JWT expired' })).toBe(false)
    expect(erroDefinitivo({ code: '22023', message: 'Diga o motivo do aviso' })).toBe(true)
    expect(erroDefinitivo({ code: '23505', message: 'x' })).toBe(true)
  })

  it('sobrevive a recarregar a página (IndexedDB)', async () => {
    const fabrica = new IDBFactory()
    const relogio = { t: 2_000_000 }
    const banco = bancoFalso()
    banco.falhas = 5
    const antes = criar(armazemIndexedDB(fabrica), banco, { relogio })
    const a = await antes.fila.adicionar('registrar_evento', toque('a1', 'no_local'))
    const b = await antes.fila.adicionar('registrar_evento', toque('a1', 'iniciado'))
    await antes.fila.processar()
    // recarregou: nova fila, mesmo IndexedDB
    banco.falhas = 0
    relogio.t += 60_000
    const depois = criar(armazemIndexedDB(fabrica), banco, { relogio })
    expect((await depois.fila.listar()).map((x) => x.id)).toEqual([a.id, b.id])
    await depois.fila.processar()
    expect(banco.aplicados).toEqual([a.id, b.id])
    expect(await depois.fila.listar()).toHaveLength(0)
  })

  it('chamadas simultâneas de processar não enviam duas vezes', async () => {
    const { fila, banco } = criar(armazemMemoria())
    await fila.adicionar('registrar_evento', toque('a1', 'no_local'))
    await Promise.all([fila.processar(), fila.processar(), fila.processar()])
    expect(banco.chamadas).toBe(1)
  })

  it('avisa a tela quando a fila muda', async () => {
    const { fila } = criar(armazemMemoria())
    const vistos: number[] = []
    const parar = fila.aoMudar((acoes) => vistos.push(acoes.length))
    await fila.adicionar('registrar_evento', toque('a1', 'no_local'))
    await fila.processar()
    parar()
    expect(vistos).toEqual([1, 0])
  })

  it('quando o sinal volta, envia na hora (sem esperar o tempo da falha de rede)', async () => {
    const { fila, banco } = criar(armazemMemoria())
    await fila.adicionar('registrar_evento', toque('a1', 'no_local'))
    const alvo = new EventTarget()
    banco.falhas = 1
    const desligar = fila.ligar(alvo as unknown as Window, 60_000)
    await fila.processar()
    expect(banco.aplicados).toHaveLength(0)
    await fila.processar()
    expect(banco.chamadas).toBe(1) // relógio parado: ainda esperando
    alvo.dispatchEvent(new Event('online'))
    await new Promise((r) => setTimeout(r, 10))
    await fila.processar()
    desligar()
    expect(banco.aplicados).toHaveLength(1)
    expect(await fila.listar()).toHaveLength(0)
  })

  it('sem permissão: segura, mostra o motivo, força renovar a sessão e entrega quando volta', async () => {
    const forcados: boolean[] = []
    const { fila, banco, relogio } = criar(armazemMemoria(), bancoFalso(), { sessao: (f) => { forcados.push(f); return true } })
    let negar = 3
    const enviarOriginal = banco.enviar
    banco.enviar = async (f, a) => (negar-- > 0 ? { data: null, error: { code: '42501', message: 'Sem permissão' } } : enviarOriginal(f, a))
    await fila.adicionar('registrar_evento', toque('a1', 'no_local'))
    for (let i = 0; i < 3; i++) { await fila.processar(); relogio.t += 10_000 }
    const [a] = await fila.listar()
    expect(a.situacao).toBe('a_enviar')
    expect(a.erro).toMatch(/sem permissão.*Carlos/i)
    expect(forcados).toEqual([false, true, true])
    await fila.processar()
    expect(await fila.listar()).toHaveLength(0)
  })

  it('cada ação vai só com o login que a criou', async () => {
    const usuario = { id: 'van1' as string | null }
    const { fila, banco } = criar(armazemMemoria(), bancoFalso(), { usuario })
    const a = await fila.adicionar('confirmar_escala', toque('-', 'x'))
    usuario.id = 'van2'
    const b = await fila.adicionar('registrar_evento', toque('a9', 'no_local'))
    await fila.processar()
    expect(banco.aplicados).toEqual([b.id]) // a da Van 1 espera, visível
    expect((await fila.listar()).map((x) => x.id)).toEqual([a.id])
    usuario.id = 'van1'
    await fila.processar()
    expect(banco.aplicados).toEqual([b.id, a.id])
  })

  it('chamada que nunca responde não congela a fila', async () => {
    const { fila, banco, relogio } = criar(armazemMemoria(), bancoFalso(), { tempoLimiteMs: 20 })
    const enviarOriginal = banco.enviar
    let pendurar = true
    banco.enviar = (f, a) => (pendurar ? new Promise(() => {}) : enviarOriginal(f, a))
    await fila.adicionar('registrar_evento', toque('a1', 'no_local'))
    await fila.processar()
    expect(await fila.listar()).toHaveLength(1)
    pendurar = false
    relogio.t += 1000
    await fila.processar()
    expect(await fila.listar()).toHaveLength(0)
  })

  it('o banco aplicou mas a resposta se perdeu: o reenvio é "repetido" e sai da fila', async () => {
    const { fila, banco, relogio } = criar(armazemMemoria())
    const enviarOriginal = banco.enviar
    let perder = true
    banco.enviar = async (f, a) => { const r = await enviarOriginal(f, a); if (perder) { perder = false; throw new TypeError('Failed to fetch') } return r }
    const respostas: unknown[] = []
    fila.aoEntregar((_a, r) => respostas.push(r))
    await fila.adicionar('registrar_evento', toque('a1', 'no_local'))
    await fila.processar()
    relogio.t += 1000
    await fila.processar()
    expect(banco.aplicados).toHaveLength(1)
    expect(respostas).toEqual(['repetido'])
    expect(await fila.listar()).toHaveLength(0)
  })

  it('duas filas no mesmo IndexedDB (duas abas): falha de uma não ressuscita o que a outra entregou', async () => {
    const fabrica = new IDBFactory()
    const relogio = { t: 3_000_000 }
    const banco = bancoFalso()
    const aba1 = criar(armazemIndexedDB(fabrica), banco, { relogio })
    const aba2 = criar(armazemIndexedDB(fabrica), banco, { relogio })
    const a = await aba1.fila.adicionar('registrar_evento', toque('a1', 'no_local'))
    await aba2.fila.processar()
    expect(banco.aplicados).toEqual([a.id])
    // a aba 1 ainda tinha a ação na memória e marca falha: não volta para a fila
    await armazemIndexedDB(fabrica).atualizar({ ...a, tentativas: 1 })
    expect(await aba1.fila.listar()).toHaveLength(0)
  })
})

describe('lista do dia guardada', () => {
  it('guarda e lê sem sinal', async () => {
    const fabrica = new IDBFactory()
    expect(await lerLista('van1:2026-12-03', fabrica)).toBeNull()
    await guardarLista('van1:2026-12-03', [{ id: 'a1' }], fabrica)
    expect((await lerLista<{ id: string }[]>('van1:2026-12-03', fabrica))?.dados).toEqual([{ id: 'a1' }])
  })

  it('contato de leva e busca pela chave cliente + nome, nunca pelo id', () => {
    expect(chaveContato({ cliente_id: 'c1', nome: ' Maria ' })).toBe('c1|maria')
    expect(chaveContato({ cliente_id: 'c1', nome: 'MARIA' })).toBe(chaveContato({ cliente_id: 'c1', nome: 'maria' }))
  })
})

describe('erros definitivos do Storage e do esquema (R40)', () => {
  const gasto = (foto: Blob | null) => (id: string, hora: string) =>
    ({ p_id: id, p_valor: 10, p_hora_celular: hora, ...(foto ? { p_foto: `e/v/${id}.jpg`, _foto: foto } : {}) })
  const blob = new Blob(['x'], { type: 'image/jpeg' })

  function filaCom(subir: () => Promise<{ message: string; statusCode?: string; status?: number } | null>,
                   chamar: (f: string, a: Record<string, unknown>) => Promise<RespostaBanco>) {
    const entregas: { funcao: string; aviso?: string }[] = []
    const fila = new Fila({
      armazem: armazemMemoria(),
      enviar: (f, a) => enviarComCupom(f, a, subir, chamar),
      renovarSessao: async () => true, usuarioAtual: async () => 'van1', esperaBaseMs: 1000, esperaMaxMs: 8000,
    })
    fila.aoEntregar((a, _r, aviso) => entregas.push({ funcao: a.funcao, aviso }))
    return { fila, entregas }
  }

  it('upload 403: o gasto vai sem a foto, com aviso "foto não enviada", e a fila segue', async () => {
    const chamar = vi.fn(async (_f: string, _a: Record<string, unknown>): Promise<RespostaBanco> => ({ data: 'aplicado', error: null }))
    const { fila, entregas } = filaCom(async () => ({ message: 'new row violates row-level security policy', statusCode: '403' }), chamar)
    await fila.adicionar('registrar_gasto', gasto(blob))
    await fila.adicionar('registrar_vale', gasto(null))
    await fila.processar()
    expect(await fila.listar()).toEqual([])
    expect(chamar.mock.calls[0][1]).not.toHaveProperty('p_foto')
    expect(chamar.mock.calls[0][1]).not.toHaveProperty('_foto')
    expect(entregas).toEqual([{ funcao: 'registrar_gasto', aviso: 'foto_nao_enviada' }, { funcao: 'registrar_vale', aviso: undefined }])
  })

  it('foto já enviada (409) segue com a foto; 413 e 415 também não travam', async () => {
    for (const [st, comFoto] of [['409', true], ['413', false], ['415', false]] as const) {
      const chamar = vi.fn(async (_f: string, _a: Record<string, unknown>): Promise<RespostaBanco> => ({ data: 'aplicado', error: null }))
      const { fila } = filaCom(async () => ({ message: 'erro', statusCode: st }), chamar)
      await fila.adicionar('registrar_gasto', gasto(blob))
      await fila.processar()
      expect(await fila.listar()).toEqual([])
      expect('p_foto' in chamar.mock.calls[0][1]).toBe(comFoto)
    }
  })

  it('falha de rede, 5xx, 429 ou token vencido no upload: continua esperando', async () => {
    const casos: (() => Promise<{ message: string; statusCode?: string } | null>)[] = [
      async () => { throw new TypeError('Failed to fetch') },
      async () => ({ message: 'Internal', statusCode: '500' }),
      async () => ({ message: 'Too many', statusCode: '429' }),
      async () => ({ message: 'jwt expired', statusCode: '403' }),
    ]
    for (const subir of casos) {
      const chamar = vi.fn(async (_f: string, _a: Record<string, unknown>): Promise<RespostaBanco> => ({ data: 'aplicado', error: null }))
      const { fila } = filaCom(subir, chamar)
      await fila.adicionar('registrar_gasto', gasto(blob))
      await fila.processar()
      const [a] = await fila.listar()
      expect(a.situacao).toBe('a_enviar')
      expect(a.args).toHaveProperty('p_foto')
      expect(chamar).not.toHaveBeenCalled()
    }
  })

  it('PGRST202 (função não encontrada): ação em erro com "Atualize o aplicativo" e as seguintes são enviadas', async () => {
    const chamar = vi.fn(async (f: string) => (f === 'registrar_gasto'
      ? { data: null, error: { code: 'PGRST202', message: 'Could not find the function' } }
      : { data: 'aplicado', error: null }))
    const { fila, entregas } = filaCom(async () => null, chamar)
    await fila.adicionar('registrar_gasto', gasto(null))
    await fila.adicionar('registrar_vale', gasto(null))
    await fila.processar()
    const [a, ...resto] = await fila.listar()
    expect(resto).toEqual([])
    expect(a.situacao).toBe('erro')
    expect(a.erro).toMatch(/Atualize o aplicativo/)
    expect(entregas.map((e) => e.funcao)).toEqual(['registrar_vale'])
    expect(erroDefinitivo({ code: 'PGRST204', message: 'column' })).toBe(true)
  })
})

describe('listas antigas saem do celular (R43)', () => {
  it('lista de 3 dias atrás some ao guardar a de hoje; a de ontem e a de anteontem ficam; chaves sem data ficam', async () => {
    const f = new IDBFactory()
    const agora = new Date('2026-12-03T15:00:00Z')
    await guardarLista('lista:v1:2026-11-30', { x: 1 }, f, new Date('2026-11-30T15:00:00Z'))
    await guardarLista('caixa:v1:2026-11-29', { x: 1 }, f, new Date('2026-11-30T15:00:00Z'))
    await guardarLista('lista:v1:2026-12-01', { x: 1 }, f, new Date('2026-12-01T15:00:00Z'))
    await guardarLista('lista:v1:2026-12-02', { x: 1 }, f, new Date('2026-12-02T15:00:00Z'))
    await guardarLista('ponto:pessoas', ['p'], f, new Date('2026-11-01T15:00:00Z'))
    await guardarLista('lista:v1:2026-12-03', { x: 1 }, f, agora)
    expect(await lerLista('lista:v1:2026-11-30', f)).toBeNull()
    expect(await lerLista('caixa:v1:2026-11-29', f)).toBeNull()
    expect(await lerLista('lista:v1:2026-12-01', f)).not.toBeNull()
    expect(await lerLista('lista:v1:2026-12-02', f)).not.toBeNull()
    expect(await lerLista('lista:v1:2026-12-03', f)).not.toBeNull()
    expect(await lerLista('ponto:pessoas', f)).not.toBeNull()
  })
})

describe('sair apaga as listas do celular (R81)', () => {
  it('apaga as listas guardadas e mantém as ações ainda não enviadas', async () => {
    const f = new IDBFactory()
    await guardarLista('lista:v1:2026-12-03', { nome: 'Ana', rua: 'Rua A' }, f, new Date('2026-12-03T15:00:00Z'))
    const arm = armazemIndexedDB(f)
    await arm.gravar({ id: 'x1', funcao: 'registrar_evento', args: {}, hora: '2026-12-03T15:00:00Z', seq: 1, tentativas: 0, proximaEm: 0, situacao: 'pendente' } as never)
    await apagarListas(f)
    expect(await lerLista('lista:v1:2026-12-03', f)).toBeNull()
    expect((await arm.todas()).map((a) => a.id)).toEqual(['x1'])
    // carga que chega depois de sair não volta para o celular; depois de entrar de novo, volta a guardar
    await guardarLista('lista:v1:2026-12-03', { nome: 'Ana' }, f, new Date('2026-12-03T15:00:00Z'))
    expect(await lerLista('lista:v1:2026-12-03', f)).toBeNull()
    liberarListas()
    await guardarLista('lista:v1:2026-12-03', { nome: 'Ana' }, f, new Date('2026-12-03T15:00:00Z'))
    expect(await lerLista('lista:v1:2026-12-03', f)).not.toBeNull()
  })
})
