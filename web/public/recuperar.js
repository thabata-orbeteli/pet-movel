// Tela branca depois de publicar (Tata 30/12): quem abre o app bem na hora de uma publicação pode receber (e o
// navegador guardar) o arquivo principal errado. Aqui: se ele não carregar, espera o certo estar no ar, troca a cópia
// guardada e recarrega. Sem sinal não apaga nada. Arquivo à parte porque a CSP não deixa script dentro da página.
;(function () {
  var CHAVE = 'recuperar-app'
  var ESPERA = 5000
  var TENTATIVAS = 24 // 2 minutos

  function ehScript(r) {
    return r.ok && /javascript/.test(r.headers.get('content-type') || '')
  }

  async function limpar() {
    // a cópia guardada pelo app instalado (service worker) também pode estar errada
    if ('serviceWorker' in navigator) {
      var regs = await navigator.serviceWorker.getRegistrations()
      await Promise.all(regs.map(function (r) { return r.unregister() }))
    }
    if ('caches' in window) {
      var nomes = await caches.keys()
      await Promise.all(nomes.map(function (n) { return caches.delete(n) }))
    }
  }

  async function tentar(src, falta) {
    try {
      // endereço com "?" passa por fora das cópias guardadas: responde o que está no ar agora
      if (ehScript(await fetch(src + '?agora=' + Date.now(), { cache: 'no-store' }))) {
        await limpar()
        // troca a cópia do navegador; se ainda vier a errada, tenta de novo daqui a pouco
        if (ehScript(await fetch(src, { cache: 'reload' }))) return location.reload()
      }
      // a versão desta página já saiu do ar: a página nova aponta para o arquivo certo
      var pagina = await (await fetch('/?agora=' + Date.now(), { cache: 'no-store' })).text()
      if (pagina.indexOf('/assets/') >= 0 && pagina.indexOf(new URL(src).pathname) < 0) {
        await limpar()
        return location.reload()
      }
    } catch (e) { /* sem sinal: tenta de novo */ }
    if (falta > 1) setTimeout(function () { void tentar(src, falta - 1) }, ESPERA)
  }

  window.addEventListener('error', function (ev) {
    var el = ev.target
    if (!el || el.tagName !== 'SCRIPT' || el.type !== 'module' || !el.src) return
    // no máximo 3 recargas seguidas em 10 minutos, para nunca ficar recarregando sem parar
    var agora = Date.now()
    var antes = []
    try { antes = JSON.parse(sessionStorage.getItem(CHAVE) || '[]').filter(function (t) { return agora - t < 600000 }) } catch (e) { /* segue */ }
    if (antes.length >= 3) return
    try { sessionStorage.setItem(CHAVE, JSON.stringify(antes.concat(agora))) } catch (e) { return }
    void tentar(el.src, TENTATIVAS)
  }, true)
})()
