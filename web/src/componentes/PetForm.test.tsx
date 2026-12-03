import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import * as dados from '../dados/pets'
import PetForm from './PetForm'

vi.mock('../dados/pets', () => ({ salvarPet: vi.fn() }))
const m = vi.mocked(dados)

const especies = [{ id: 'cao', nome: 'Cachorro' }, { id: 'gato', nome: 'Gato' }]
const racas = [
  { id: 'poodle', especie_id: 'cao', nome: 'Poodle', porte_padrao: 'P' as const },
  { id: 'labrador', especie_id: 'cao', nome: 'Labrador', porte_padrao: 'G' as const },
  { id: 'srd', especie_id: 'cao', nome: 'Vira-lata', porte_padrao: null },
  { id: 'siames', especie_id: 'gato', nome: 'Siamês', porte_padrao: 'P' as const },
]
const tipos = [{ id: 't1', nome: 'Pet G' }, { id: 't2', nome: 'Pelo embolado' }]

function abrir() {
  const onSalvo = vi.fn()
  render(<PetForm clienteId="c1" especies={especies} racas={racas} tiposComissao={tipos} onSalvo={onSalvo} onCancelar={() => {}} />)
  return { onSalvo }
}

async function escolher(u: ReturnType<typeof userEvent.setup>, lista: string, texto: string, opcao: RegExp) {
  await u.type(screen.getByRole('combobox', { name: lista }), texto)
  await u.click(await screen.findByRole('option', { name: opcao }))
}

beforeEach(() => {
  vi.resetAllMocks()
  m.salvarPet.mockResolvedValue('p1')
})

describe('PetForm', () => {
  it('escolher espécie e raça sugere o porte, e trocar a raça sugere o novo', async () => {
    const u = userEvent.setup()
    abrir()
    await escolher(u, 'Espécie', 'cach', /Cachorro/)
    await escolher(u, 'Raça', 'poo', /Poodle/)
    expect(screen.getByRole('radio', { name: 'P' })).toBeChecked()
    expect(screen.getByText(/Sugerido pela raça/)).toBeInTheDocument()

    await u.click(screen.getByRole('button', { name: 'Limpar Raça' }))
    await escolher(u, 'Raça', 'labra', /Labrador/)
    expect(screen.getByRole('radio', { name: 'G' })).toBeChecked()
  })

  it('só oferece raças da espécie escolhida', async () => {
    const u = userEvent.setup()
    abrir()
    await escolher(u, 'Espécie', 'gato', /Gato/)
    await u.click(screen.getByRole('combobox', { name: 'Raça' }))
    expect(await screen.findByRole('option', { name: 'Siamês' })).toBeInTheDocument()
    expect(screen.queryByRole('option', { name: 'Poodle' })).not.toBeInTheDocument()
  })

  it('o porte pode ser mudado à mão e salvar envia dados e comissões', async () => {
    const u = userEvent.setup()
    const { onSalvo } = abrir()
    await u.type(screen.getByLabelText('Nome do pet'), ' Thor ')
    await escolher(u, 'Espécie', 'cach', /Cachorro/)
    await escolher(u, 'Raça', 'poo', /Poodle/)
    await u.click(screen.getByRole('radio', { name: 'M' }))
    expect(screen.getByRole('radio', { name: 'M' })).toBeChecked()
    expect(screen.queryByText(/Sugerido pela raça/)).not.toBeInTheDocument()
    await u.click(screen.getByRole('radio', { name: 'Macho' }))
    await u.type(screen.getByLabelText('Observações para a equipe'), 'medo de secador')
    await u.click(screen.getByRole('checkbox', { name: 'Pet G' }))
    await u.click(screen.getByRole('button', { name: 'Salvar pet' }))

    await waitFor(() => expect(m.salvarPet).toHaveBeenCalled())
    const [pet, comissoes] = m.salvarPet.mock.calls[0]
    expect(pet).toMatchObject({
      cliente_id: 'c1', nome: 'Thor', especie_id: 'cao', raca_id: 'poodle', porte: 'M', sexo: 'macho',
      observacoes: 'medo de secador', pelagem: null, nascimento: null, ativo: true,
    })
    expect(comissoes).toEqual(['t1'])
    await waitFor(() => expect(onSalvo).toHaveBeenCalled())
  })

  it('não salva sem nome, espécie e porte', async () => {
    const u = userEvent.setup()
    abrir()
    await u.click(screen.getByRole('button', { name: 'Salvar pet' }))
    const alerta = await screen.findByRole('alert')
    expect(alerta).toHaveTextContent('Informe o nome do pet.')
    expect(alerta).toHaveTextContent('Escolha a espécie do pet.')
    expect(m.salvarPet).not.toHaveBeenCalled()
  })
})
