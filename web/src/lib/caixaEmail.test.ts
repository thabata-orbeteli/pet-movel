import { describe, expect, it } from 'vitest'
import { seloAnexo } from './caixaEmail'

describe('seloAnexo', () => {
  it('pela extensão ou pelo tipo', () => {
    expect(seloAnexo('015995.pdf', 'application/octet-stream').texto).toBe('PDF')
    expect(seloAnexo('015995.XML', '').texto).toBe('XML')
    expect(seloAnexo('foto', 'image/jpeg').texto).toBe('IMG')
    expect(seloAnexo('planilha.csv', '').texto).toBe('CSV')
    expect(seloAnexo('arquivo.txt', 'text/plain').texto).toBe('TXT')
    expect(seloAnexo('semextensao', '').texto).toBe('ARQ')
  })
})
