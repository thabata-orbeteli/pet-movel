import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import App from './App'

describe('App', () => {
  it('mostra o nome da empresa', () => {
    render(<App />)
    expect(screen.getByRole('heading', { name: 'Studio Pet Móvel' })).toBeInTheDocument()
  })
})
