import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import * as lib from '../lib/abrirBackup'
import AbrirBackup from './AbrirBackup'

vi.mock('../lib/abrirBackup', async (orig) => ({ ...(await orig<typeof lib>()), abrirBackup: vi.fn() }))
const abrir = vi.mocked(lib.abrirBackup)

beforeEach(() => {
  vi.resetAllMocks()
  URL.createObjectURL = vi.fn(() => 'blob:x')
})

describe('página Abrir backup', () => {
  it('pede os arquivos, abre e oferece o backup.zip; erro em português', async () => {
    const u = userEvent.setup()
    render(<AbrirBackup />)
    await u.click(screen.getByRole('button', { name: 'Abrir' }))
    expect(screen.getByRole('alert')).toHaveTextContent('Escolha o arquivo do backup.')
    await u.upload(screen.getByLabelText(/Arquivo do backup/), new File(['x'], 'backup-2026-12-04.pmb'))
    await u.upload(screen.getByLabelText(/Chave privada/), new File(['-----BEGIN'], 'chave_privada.pem'))
    await u.type(screen.getByLabelText('Senha da chave'), 's')
    abrir.mockRejectedValueOnce(new lib.ErroAbrir('Senha errada (ou este não é o arquivo da chave privada).'))
    await u.click(screen.getByRole('button', { name: 'Abrir' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Senha errada')
    abrir.mockResolvedValueOnce(new Uint8Array(2048))
    await u.click(screen.getByRole('button', { name: 'Abrir' }))
    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('Abriu! O backup está certo (2 KB).'))
    expect(screen.getByRole('link', { name: 'Baixar backup-2026-12-04.zip' })).toHaveAttribute('download', 'backup-2026-12-04.zip')
  })
})
