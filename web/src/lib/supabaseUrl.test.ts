import { describe, expect, it } from 'vitest'
import { limparUrl } from './supabase'

describe('endereço do Supabase', () => {
  it('tira /rest/v1, barra no fim e espaços', () => {
    expect(limparUrl(' https://abc.supabase.co/rest/v1 ')).toBe('https://abc.supabase.co')
    expect(limparUrl('https://abc.supabase.co/rest/v1/')).toBe('https://abc.supabase.co')
    expect(limparUrl('https://abc.supabase.co/')).toBe('https://abc.supabase.co')
    expect(limparUrl('https://abc.supabase.co')).toBe('https://abc.supabase.co')
    expect(limparUrl('')).toBeUndefined()
  })
})
