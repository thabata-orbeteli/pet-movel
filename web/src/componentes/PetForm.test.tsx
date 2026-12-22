import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import * as dados from '../dados/pets'
import PetForm from './PetForm'

vi.mock('../dados/pets', () => ({ salvarPet: vi.fn(), inativarPet: vi.fn() }))
const m = vi.mocked(dados)

const especies = [{ id: 'cao', nome: 'Cachorro' }, { id: 'gato', nome: 'Gato' }]
const racas = [
  { id: 'poodle', especie_id: 'cao', nome: 'Poodle', porte_padrao: 'P' as const, pelagem_padrao: 'Encaracolada' },
  { id: 'labrador', especie_id: 'cao', nome: 'Labrador', porte_padrao: 'G' as const, pelagem_padrao: 'Dupla' },
  { id: 'srd', especie_id: 'cao', nome: 'Vira-lata', porte_padrao: null, pelagem_padrao: null },
  { id: 'siames', especie_id: 'gato', nome: 'Siamês', porte_padrao: 'P' as const, pelagem_padrao: 'Curta' },
]

function abrir() {
  const onSalvo = vi.fn()
  render(<PetForm clienteId="c1" especies={especies} racas={racas} onSalvo={onSalvo} onCancelar={() => {}} />)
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
    expect(screen.getByRole('combobox', { name: 'Porte' })).toHaveValue('P')
    expect(screen.getByText(/Sugerido pela raça/)).toBeInTheDocument()

    await u.click(screen.getByRole('button', { name: 'Limpar Raça' }))
    await escolher(u, 'Raça', 'labra', /Labrador/)
    expect(screen.getByRole('combobox', { name: 'Porte' })).toHaveValue('G')
  })

  it('U94: nome vazio ou genérico vira o nome da raça; nome de verdade fica', async () => {
    const u = userEvent.setup()
    abrir()
    await escolher(u, 'Espécie', 'cach', /Cachorro/)
    await escolher(u, 'Raça', 'poo', /Poodle/)
    expect(screen.getByLabelText('Nome do pet')).toHaveValue('Poodle')
    await u.click(screen.getByRole('button', { name: 'Limpar Raça' }))
    await escolher(u, 'Raça', 'labra', /Labrador/)
    expect(screen.getByLabelText('Nome do pet')).toHaveValue('Labrador')

    await u.clear(screen.getByLabelText('Nome do pet'))
    await u.type(screen.getByLabelText('Nome do pet'), 'Jack')
    await u.click(screen.getByRole('button', { name: 'Limpar Raça' }))
    await escolher(u, 'Raça', 'poo', /Poodle/)
    expect(screen.getByLabelText('Nome do pet')).toHaveValue('Jack')
  })

  it('U98: desmarcar "Pet ativo" pede o motivo, mostra de quantos agendamentos sai e inativa pelo banco', async () => {
    const u = userEvent.setup()
    m.inativarPet.mockResolvedValue({ agendamentos: 2, cancelados: 1, agenda_fixa: 1 })
    const pet = { id: 'p1', cliente_id: 'c1', nome: 'Thor', especie_id: 'cao', raca_id: null, sexo: null, porte: 'M' as const,
      pelagem: null, nascimento: null, idoso: false, observacoes: null, ativo: true }
    const onSalvo = vi.fn()
    render(<PetForm clienteId="c1" pet={pet} especies={especies} racas={racas} onSalvo={onSalvo} onCancelar={() => {}} />)
    await u.click(screen.getByRole('checkbox', { name: 'Pet ativo' }))
    expect(await screen.findByText(/O pet sai de 2 agendamentos \(1 fica sem pet e é cancelado\) e de 1 posição da agenda fixa/)).toBeInTheDocument()
    await u.click(screen.getByRole('button', { name: 'Salvar pet' }))
    expect(screen.getByRole('alert')).toHaveTextContent('Escolha o motivo')
    await escolher(u, 'Motivo', 'out', /Outro/)
    await u.type(screen.getByLabelText('Qual? (opcional)'), 'mudou de cidade')
    await u.click(screen.getByRole('button', { name: 'Salvar pet' }))
    await waitFor(() => expect(m.inativarPet).toHaveBeenLastCalledWith('p1', 'Outro: mudou de cidade', true))
    expect(m.salvarPet).toHaveBeenCalledWith(expect.objectContaining({ ativo: true }))
    expect(onSalvo).toHaveBeenCalled()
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
    await u.clear(screen.getByRole('combobox', { name: 'Porte' }))
    await escolher(u, 'Porte', 'm', /^M$/)
    expect(screen.getByRole('combobox', { name: 'Porte' })).toHaveValue('M')
    expect(screen.queryByText(/Sugerido pela raça/)).not.toBeInTheDocument()
    await escolher(u, 'Sexo', 'mac', /Macho/)
    await u.type(screen.getByLabelText('Observações para a equipe'), 'medo de secador')
    // sem "G por padrão" na ficha (S04, D-115.1)
    expect(screen.queryByText(/por padrão/)).not.toBeInTheDocument()
    await u.click(screen.getByRole('button', { name: 'Salvar pet' }))

    await waitFor(() => expect(m.salvarPet).toHaveBeenCalled())
    const [pet] = m.salvarPet.mock.calls[0]
    expect(pet).toMatchObject({
      cliente_id: 'c1', nome: 'Thor', especie_id: 'cao', raca_id: 'poodle', porte: 'M', sexo: 'macho',
      observacoes: 'medo de secador', pelagem: 'Encaracolada', nascimento: null, idoso: false, ativo: true,
    })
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
  it('U49: anotação da equipe na ficha: copiar para as observações limpa a anotação ao salvar', async () => {
    const u = userEvent.setup()
    const pet = { id: 'p1', cliente_id: 'c1', nome: 'Thor', especie_id: 'cao', raca_id: null, sexo: null, porte: 'M' as const,
      pelagem: null, nascimento: null, idoso: false, observacoes: 'Medo de secador', nota_equipe: 'Morde na pata', ativo: true }
    render(<PetForm clienteId="c1" pet={pet} especies={especies} racas={racas} onSalvo={() => {}} onCancelar={() => {}} />)
    expect(screen.getByLabelText('Anotação da equipe')).toHaveValue('Morde na pata')
    await u.click(screen.getByRole('button', { name: 'Copiar para as observações' }))
    expect(screen.getByLabelText('Observações para a equipe')).toHaveValue('Medo de secador\nMorde na pata')
    await u.click(screen.getByRole('button', { name: 'Salvar pet' }))
    await waitFor(() => expect(m.salvarPet).toHaveBeenCalled())
    expect(m.salvarPet.mock.calls.at(-1)![0]).toMatchObject({ observacoes: 'Medo de secador\nMorde na pata', nota_equipe: null })
  })
  it('U66: marcar pet idoso vai junto ao salvar', async () => {
    const u = userEvent.setup()
    const pet = { id: 'p1', cliente_id: 'c1', nome: 'Thor', especie_id: 'cao', raca_id: null, sexo: null, porte: 'M' as const,
      pelagem: null, nascimento: null, idoso: false, observacoes: null, ativo: true }
    render(<PetForm clienteId="c1" pet={pet} especies={especies} racas={racas} onSalvo={() => {}} onCancelar={() => {}} />)
    await u.click(screen.getByLabelText('Pet idoso'))
    await u.click(screen.getByRole('button', { name: 'Salvar pet' }))
    await waitFor(() => expect(m.salvarPet).toHaveBeenCalled())
    expect(m.salvarPet.mock.calls.at(-1)![0]).toMatchObject({ idoso: true })
  })
  it('U91: a raça preenche a pelagem, que pode ser trocada; raça sem padrão mantém a atual', async () => {
    const u = userEvent.setup()
    abrir()
    await u.type(screen.getByLabelText('Nome do pet'), 'Thor')
    await escolher(u, 'Espécie', 'cach', /Cachorro/)
    await escolher(u, 'Raça', 'labra', /Labrador/)
    const pelagem = screen.getByRole('combobox', { name: 'Pelagem' })
    expect(pelagem).toHaveValue('Dupla')
    await u.click(screen.getByRole('button', { name: 'Limpar Pelagem' }))
    await escolher(u, 'Pelagem', 'cur', /Curta/)
    await u.click(screen.getByRole('button', { name: 'Limpar Raça' }))
    await escolher(u, 'Raça', 'vira', /Vira-lata/)
    expect(pelagem).toHaveValue('Curta')
    await u.click(screen.getByRole('button', { name: 'Salvar pet' }))
    await waitFor(() => expect(m.salvarPet).toHaveBeenCalled())
    expect(m.salvarPet.mock.calls.at(-1)![0]).toMatchObject({ raca_id: 'srd', pelagem: 'Curta' })
  })
  it('U91: texto antigo fora da lista continua no pet', async () => {
    const u = userEvent.setup()
    const pet = { id: 'p1', cliente_id: 'c1', nome: 'Thor', especie_id: 'cao', raca_id: null, sexo: null, porte: 'M' as const,
      pelagem: 'média', nascimento: null, idoso: false, observacoes: null, ativo: true }
    render(<PetForm clienteId="c1" pet={pet} especies={especies} racas={racas} onSalvo={() => {}} onCancelar={() => {}} />)
    expect(screen.getByRole('combobox', { name: 'Pelagem' })).toHaveValue('média')
    await u.click(screen.getByRole('button', { name: 'Salvar pet' }))
    await waitFor(() => expect(m.salvarPet).toHaveBeenCalled())
    expect(m.salvarPet.mock.calls.at(-1)![0]).toMatchObject({ pelagem: 'média' })
  })
})
