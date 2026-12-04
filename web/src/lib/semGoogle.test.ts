import { describe, expect, it } from 'vitest'
import html from '../../index.html?raw'

describe('fontes do próprio site (R81)', () => {
  it('o index.html não chama o Google Fonts', () => {
    expect(html).toContain('<title>')
    expect(html).not.toMatch(/fonts\.(googleapis|gstatic)\.com/)
  })
})
