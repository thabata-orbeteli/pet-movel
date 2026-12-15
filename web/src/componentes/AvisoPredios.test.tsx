import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import * as dados from '../dados/clientes'
import AvisoPredios from './AvisoPredios'

vi.mock('../dados/clientes')
const d = vi.mocked(dados)
const cli = (id: string, nome: string) =>
  ({ id, nome, rua: 'Rua das Flores', numero: '100', cep: '09750730', bairro: 'Centro', cidade: 'Santo André' })

beforeEach(() => {
  vi.resetAllMocks()
  d.listarClientesSemCondominio.mockResolvedValue([cli('a', 'Ana'), cli('b', 'Bia'), cli('c', 'Caio')])
  d.listarPrediosIgnorados.mockResolvedValue([])
  d.listarCondominios.mockResolvedValue([])
  d.cadastrarPredio.mockResolvedValue('co1')
  d.ignorarPredio.mockResolvedValue()
})

describe('AvisoPredios', () => {
  it('avisa e cria o condomínio só com o nome', async () => {
    const u = userEvent.setup()
    const mudou = vi.fn()
    render(<AvisoPredios onMudou={mudou} />)
    expect(await screen.findByText('3 clientes na Rua das Flores, 100')).toBeInTheDocument()
    expect(screen.getByText('Ana, Bia, Caio')).toBeInTheDocument()
    await u.click(screen.getByRole('button', { name: 'Cadastrar condomínio' }))
    await u.type(screen.getByRole('combobox', { name: 'Condomínio' }), 'Edifício Flores')
    await u.click(screen.getByRole('option', { name: /Cadastrar/ }))
    await u.click(screen.getByRole('button', { name: 'Ligar os clientes' }))
    await waitFor(() => expect(d.cadastrarPredio).toHaveBeenCalledWith(['a', 'b', 'c'], { nome: 'Edifício Flores' }))
    expect(mudou).toHaveBeenCalled()
  })

  it('"Ignorar" grava as chaves do endereço', async () => {
    const u = userEvent.setup()
    render(<AvisoPredios onMudou={() => {}} />)
    await u.click(await screen.findByRole('button', { name: 'Ignorar' }))
    await waitFor(() => expect(d.ignorarPredio).toHaveBeenCalledWith(['cep:09750730|100', 'rua:rua flores|100']))
  })
})
