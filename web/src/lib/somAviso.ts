/**
 * Som do aviso de suporte (Thábata 19/12, item 9): toca em qualquer tela do admin quando a van pede algo.
 *
 * Limite do navegador: página que o usuário ainda não tocou não pode tocar som (Chrome, Safari e Edge bloqueiam
 * o "autoplay"). Por isso o som é "destravado" no primeiro clique ou tecla depois de abrir o app; até lá o aviso
 * aparece na tela com um botão "Ligar o som". O som é gerado na hora (Web Audio), sem arquivo de áudio.
 */

type Ctx = AudioContext
let ctx: Ctx | null = null

function criar(): Ctx | null {
  if (ctx) return ctx
  const C = (globalThis as { AudioContext?: typeof AudioContext; webkitAudioContext?: typeof AudioContext }).AudioContext
    ?? (globalThis as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
  if (!C) return null
  try {
    ctx = new C()
  } catch {
    return null
  }
  return ctx
}

/** Chamado num clique/tecla do usuário: libera o som para o resto da visita. */
export function destravarSom(): void {
  const c = criar()
  if (c && c.state === 'suspended') void c.resume().catch(() => {})
}

/** Se o navegador já deixa tocar (o usuário já clicou ou teclou nesta visita). */
export function somLiberado(): boolean {
  return ctx?.state === 'running'
}

/** Escuta o primeiro clique ou tecla para liberar o som. Devolve a função que para de escutar. */
export function destravarNoPrimeiroToque(aoLiberar?: () => void): () => void {
  const toque = () => {
    destravarSom()
    // o resume() é assíncrono: confere logo depois
    setTimeout(() => { if (somLiberado()) aoLiberar?.() }, 50)
  }
  window.addEventListener('pointerdown', toque, true)
  window.addEventListener('keydown', toque, true)
  return () => {
    window.removeEventListener('pointerdown', toque, true)
    window.removeEventListener('keydown', toque, true)
  }
}

/** Três bipes curtos, bem audíveis no notebook e no tablet. Devolve false se o navegador ainda bloqueia o som. */
export function tocarAviso(): boolean {
  const c = criar()
  if (!c) return false
  if (c.state !== 'running') {
    void c.resume().catch(() => {})
    return false
  }
  const t0 = c.currentTime + 0.02
  ;[0, 0.28, 0.56].forEach((dt, i) => {
    const osc = c.createOscillator()
    const vol = c.createGain()
    osc.type = 'square'
    osc.frequency.value = i === 2 ? 1175 : 880
    vol.gain.setValueAtTime(0.0001, t0 + dt)
    vol.gain.exponentialRampToValueAtTime(0.25, t0 + dt + 0.02)
    vol.gain.exponentialRampToValueAtTime(0.0001, t0 + dt + 0.22)
    osc.connect(vol).connect(c.destination)
    osc.start(t0 + dt)
    osc.stop(t0 + dt + 0.24)
  })
  return true
}
