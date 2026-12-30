import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import codigo from '../../public/recuperar.js?raw'
import html from '../../index.html?raw'
import pagina404 from '../../public/assets/404.html?raw'

// Tela branca depois de publicar (Tata 30/12): public/recuperar.js e public/assets/404.html
const resposta = (tipo: string, corpo = '', ok = true) => ({ ok, headers: { get: () => tipo }, text: async () => corpo })
const SRC = 'https://app.exemplo/assets/index-A.js'

describe('recuperar o app quando o arquivo principal vem errado', () => {
  const reload = vi.fn()
  let ouvinte: (e: unknown) => void
  beforeEach(() => {
    vi.useFakeTimers()
    sessionStorage.clear()
    reload.mockClear()
    const janela = { addEventListener: (_: string, f: typeof ouvinte) => { ouvinte = f } }
    new Function('window', 'navigator', 'location', codigo)(janela, {}, { reload })
  })
  afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals() })
  const falhar = (alvo: object = { tagName: 'SCRIPT', type: 'module', src: SRC }) => ouvinte({ target: alvo })

  it('index.html carrega o recuperar antes do app e a pasta assets responde 404', () => {
    expect(html.indexOf('/recuperar.js')).toBeGreaterThan(0)
    expect(html.indexOf('/recuperar.js')).toBeLessThan(html.indexOf('/src/main.tsx'))
    expect(pagina404).toContain('Arquivo não encontrado')
  })
  it('espera o arquivo certo estar no ar e só então recarrega', async () => {
    const f = vi.fn().mockResolvedValueOnce(resposta('text/html')).mockResolvedValueOnce(resposta('text/html', SRC))
      .mockResolvedValue(resposta('application/javascript'))
    vi.stubGlobal('fetch', f)
    falhar()
    await vi.advanceTimersByTimeAsync(0)
    expect(reload).not.toHaveBeenCalled()
    await vi.advanceTimersByTimeAsync(5000)
    expect(reload).toHaveBeenCalledTimes(1)
    expect(f).toHaveBeenLastCalledWith(SRC, { cache: 'reload' })
  })
  it('sem sinal não recarrega; outro elemento com erro é ignorado; no máximo 3 recargas seguidas', async () => {
    const f = vi.fn().mockRejectedValue(new Error('sem sinal'))
    vi.stubGlobal('fetch', f)
    falhar({ tagName: 'IMG', src: 'x.png' })
    expect(f).not.toHaveBeenCalled()
    falhar()
    await vi.advanceTimersByTimeAsync(300_000)
    expect(reload).not.toHaveBeenCalled()
    f.mockResolvedValue(resposta('application/javascript'))
    for (let i = 0; i < 4; i++) { falhar(); await vi.advanceTimersByTimeAsync(0) }
    expect(reload).toHaveBeenCalledTimes(2)
  })
})
