import 'fake-indexeddb/auto'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import * as dados from '../dados/rotina'
import { Fila, armazemMemoria, type Enviar } from '../lib/fila'
import VanRotina from './VanRotina'

vi.mock('../dados/rotina')
vi.mock('../lib/useHoje', () => ({ useHoje: () => '2026-12-10' }))
vi.mock('../auth/sessao', () => ({ useSessao: () => ({ usuario: { id: 'u1', nome: 'VAN 01', perfil: 'van', van_id: 'v1', empresa_id: 'e1' } }) }))
const d = vi.mocked(dados)

let fila: Fila
vi.mock('../lib/fila', async (original) => ({ ...(await original<typeof import('../lib/fila')>()), filaDaVan: () => fila }))
const semSinal: Enviar = async () => { throw new TypeError('Failed to fetch') }

beforeEach(() => {
  vi.resetAllMocks()
  fila = new Fila({ armazem: armazemMemoria(), enviar: semSinal, renovarSessao: async () => true, usuarioAtual: async () => 'u1' })
  d.carregarRotinaVan.mockResolvedValue({
    tarefas: [
      { id: 't1', nome: 'Tirar o lixo', vanId: null, diasSemana: [1, 3, 5], aCadaDias: null, dataInicio: '2026-11-01', ativo: true },
      { id: 't2', nome: 'Encher o galão', vanId: 'v1', diasSemana: [4], aCadaDias: null, dataInicio: '2026-11-01', ativo: true },
    ],
    registros: [],
    equipe: [{ id: 'a', nome: 'Angélica' }, { id: 'l', nome: 'Larissa' }, { id: 'j', nome: 'José' }],
    escalados: ['a', 'l'],
  })
})

const abrir = () => render(<MemoryRouter><VanRotina /></MemoryRouter>)

describe('Rotina na van (U14)', () => {
  it('mostra a do dia e a atrasada', async () => {
    abrir()
    const lixo = within(await screen.findByRole('listitem', { name: 'Tarefa Tirar o lixo' }))
    expect(lixo.getByText('atrasada desde ontem')).toBeInTheDocument()
    const galao = within(screen.getByRole('listitem', { name: 'Tarefa Encher o galão' }))
    expect(galao.queryByText(/atrasada/)).not.toBeInTheDocument()
  })

  it('"Fiz" com quem fez (escala de hoje) vai pela fila e a tarefa fica feita', async () => {
    const u = userEvent.setup()
    abrir()
    const item = within(await screen.findByRole('listitem', { name: 'Tarefa Encher o galão' }))
    await u.click(item.getByRole('button', { name: 'Fiz' }))
    await u.click(item.getByRole('button', { name: 'Confirmar' }))
    expect(item.getByRole('alert')).toHaveTextContent('Escolha quem da equipe.')
    await u.click(item.getByRole('combobox', { name: 'Quem fez' }))
    expect(item.queryByRole('option', { name: 'José' })).not.toBeInTheDocument()
    await u.click(item.getByRole('option', { name: 'Larissa' }))
    await u.click(item.getByRole('button', { name: 'Confirmar' }))
    expect(await item.findByText('Fiz · Larissa · a enviar')).toBeInTheDocument()
    expect(item.queryByRole('button', { name: 'Não fiz' })).not.toBeInTheDocument()
    const [a] = await fila.listar()
    expect(a.funcao).toBe('registrar_rotina')
    expect(a.args).toMatchObject({ p_id: a.id, p_tarefa: 't2', p_data: '2026-12-10', p_feito: true, p_quem: 'l', p_comentario: null })
  })

  it('"Não fiz" com comentário mantém a tarefa na lista', async () => {
    const u = userEvent.setup()
    abrir()
    const item = within(await screen.findByRole('listitem', { name: 'Tarefa Tirar o lixo' }))
    await u.click(item.getByRole('button', { name: 'Não fiz' }))
    await u.click(item.getByRole('combobox', { name: 'Quem está respondendo' }))
    await u.click(item.getByRole('option', { name: 'Angélica' }))
    await u.type(item.getByLabelText('Por que não deu? (opcional)'), 'Sem saco de lixo')
    await u.click(item.getByRole('button', { name: 'Confirmar' }))
    expect(await item.findByText('Não fiz · Angélica · Sem saco de lixo · a enviar')).toBeInTheDocument()
    expect(item.getByRole('button', { name: 'Fiz' })).toBeInTheDocument()
    await waitFor(async () => expect((await fila.listar())[0].args).toMatchObject({ p_tarefa: 't1', p_data: '2026-12-09', p_feito: false }))
  })
})
