import { createRef } from 'react'
import { act, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, expect, test, vi } from 'vitest'
import * as dados from '../dados/clientes'
import { textoDaVan } from '../lib/sino'
import ObservacaoCliente, { type ObservacaoRef } from './ObservacaoCliente'

vi.mock('../dados/clientes')
const d = vi.mocked(dados)
const campo = () => screen.getByRole('textbox', { name: 'Observação do cliente' })

beforeEach(() => {
  vi.clearAllMocks()
  d.lerObservacaoCliente.mockResolvedValue('Entrar pela rua de trás')
  d.salvarObservacaoCliente.mockResolvedValue()
})

test('mostra a que já existe e deixa mudar', async () => {
  const u = userEvent.setup()
  render(<ObservacaoCliente clienteId="c1" />)
  expect(await screen.findByText('Entrar pela rua de trás')).toBeInTheDocument()
  await u.click(screen.getByRole('button', { name: 'Mudar' }))
  await u.clear(campo())
  await u.type(campo(), 'Portão azul')
  await u.click(screen.getByRole('button', { name: 'Salvar observação' }))
  expect(d.salvarObservacaoCliente).toHaveBeenCalledWith('c1', 'Portão azul')
  expect(await screen.findByText('Portão azul')).toBeInTheDocument()
})

test('sem observação: inclui, e quem agenda guarda junto mesmo sem tocar em Salvar', async () => {
  d.lerObservacaoCliente.mockResolvedValue(null)
  const u = userEvent.setup()
  const ref = createRef<ObservacaoRef>()
  render(<ObservacaoCliente clienteId="c1" ref={ref} />)
  await u.click(await screen.findByRole('button', { name: '+ Observação do cliente' }))
  await u.type(campo(), 'Interfone quebrado')
  await act(async () => { await ref.current!.salvarSeMudou() })
  expect(d.salvarObservacaoCliente).toHaveBeenCalledWith('c1', 'Interfone quebrado')
})

test('Guardar na ficha: junta com a que já existe, sem apagar', async () => {
  const u = userEvent.setup()
  const onSalvo = vi.fn()
  render(<ObservacaoCliente clienteId="c1" acrescentar="Portão novo" onSalvo={onSalvo} />)
  await waitFor(() => expect(campo()).toHaveValue('Entrar pela rua de trás\nPortão novo'))
  await u.click(screen.getByRole('button', { name: 'Salvar observação' }))
  expect(d.salvarObservacaoCliente).toHaveBeenCalledWith('c1', 'Entrar pela rua de trás\nPortão novo')
  expect(onSalvo).toHaveBeenCalled()
})

test('texto da van sem o começo do aviso', () => {
  expect(textoDaVan('observacao_van', 'Observação · Van 1 · Ana em 23/12: portão novo: azul')).toBe('portão novo: azul')
  expect(textoDaVan('nota_pet', 'Van 1 anotou no pet Rex (Ana): morde')).toBe('Rex: morde')
  expect(textoDaVan('zona_azul', 'x')).toBeNull()
})
