import { describe, expect, it } from 'vitest'
import { htmlParaTextoSimples, htmlVazio, limparHtml, textoParaHtml } from './editorEmail'

describe('editor de e-mail', () => {
  it('texto vira HTML com quebras e sem tags de verdade', () => {
    expect(textoParaHtml('Oi <b>\n\n-- \nCarlos & cia')).toBe('Oi &lt;b&gt;<br><br>-- <br>Carlos &amp; cia')
  })
  it('HTML vira texto simples, com listas numeradas e marcadores', () => {
    expect(htmlParaTextoSimples('<b>Oi</b>,<br>Segue:<ul><li>Banho</li><li>Tosa</li></ul><ol><li>Um</li><li>Dois</li></ol>Até&nbsp;mais'))
      .toBe('Oi,\nSegue:\n• Banho\n• Tosa\n\n1. Um\n2. Dois\n\nAté mais')
  })
  it('limpa o HTML do rascunho: fica só a formatação', () => {
    const sujo = '<html><head><style>x{}</style></head><body><p onclick="x()">Oi <b>já</b> <img src="http://x/y.png" onerror="alert(1)">' +
      '<span style="color: red; position: fixed">cor</span> <a href="javascript:alert(1)">ruim</a> <a href="https://bom.com">bom</a>' +
      '<table><tr><td>célula</td></tr></table><script>alert(1)</script></p></body></html>'
    expect(limparHtml(sujo)).toBe('<p>Oi <b>já</b> <span style="color: red">cor</span> <a>ruim</a> <a href="https://bom.com">bom</a>célula</p>')
  })
  it('vazio quando só tem tags', () => {
    expect(htmlVazio('<div><br></div>')).toBe(true)
    expect(htmlVazio('<b>a</b>')).toBe(false)
  })
})
