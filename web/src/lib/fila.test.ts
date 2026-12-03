import { IDBFactory } from 'fake-indexeddb'
import { describe, expect, it } from 'vitest'
import { Fila, armazemIndexedDB, armazemMemoria, chaveContato, erroDefinitivo, espera, guardarLista, lerLista,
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
