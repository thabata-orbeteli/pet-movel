import 'fake-indexeddb/auto'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { LayoutVan } from '../layout/Layouts'
import { Fila, armazemMemoria } from '../lib/fila'
import { guardarRespostas, lerRespostas } from '../lib/respostasVan'

vi.mock('../auth/sessao', () => ({ useSessao: () => ({ usuario: { id: 'u1', nome: 'VAN 01', perfil: 'van', van_id: 'v1', empresa_id: 'e1' } }) }))
let fila: Fila
vi.mock('../lib/fila', async (original) => ({ ...(await original<typeof import('../lib/fila')>()), filaDaVan: () => fila }))

const app = () => render(
  <MemoryRouter initialEntries={['/van']}>
    <Routes>
      <Route element={<LayoutVan />}>
        <Route path="/van" element={<p>Tela Hoje</p>} />
        <Route path="/van/caixa" element={<p>Tela Caixa</p>} />
      </Route>
    </Routes>
  </MemoryRouter>,
)
const TEXTO = 'Valor diferente: esperado R$ 120,00, recebido R$ 100,00. O Carlos foi avisado.'

beforeEach(async () => {
  await guardarRespostas([])
  fila = new Fila({
    armazem: armazemMemoria(), renovarSessao: async () => true, usuarioAtual: async () => 'u1',
    enviar: async () => ({ data: { resultado: 'diferente', esperado: 120 }, error: null }),
  })
})

describe('avisos para a equipe no topo do app da van', () => {
  it('recebimento entregue com "Hoje" aberto: aparece em Hoje e no Caixa, sobrevive a recarregar e some no Ok', async () => {
    const u = userEvent.setup()
    const { unmount } = app()
    expect(await screen.findByText('Tela Hoje')).toBeInTheDocument()
    await fila.adicionar('registrar_recebimento', (id, hora) => ({ p_id: id, p_valor: 100, p_hora_celular: hora }))
    await fila.processar()
    expect(await screen.findByText(TEXTO)).toBeInTheDocument()

    await u.click(screen.getByRole('link', { name: /^Caixa/ }))
    expect(await screen.findByText('Tela Caixa')).toBeInTheDocument()
    expect(screen.getByText(TEXTO)).toBeInTheDocument()

    unmount() // recarregar a página
    app()
    expect(await screen.findByText(TEXTO)).toBeInTheDocument()
    await u.click(screen.getByRole('button', { name: `Ok: ${TEXTO}` }))
    expect(screen.queryByText(TEXTO)).not.toBeInTheDocument()

    await waitFor(async () => expect(await lerRespostas()).toEqual([]))
  })

  it('resposta sem nada a avisar não aparece', async () => {
    fila = new Fila({
      armazem: armazemMemoria(), renovarSessao: async () => true, usuarioAtual: async () => 'u1',
      enviar: async () => ({ data: { resultado: 'aplicado' }, error: null }),
    })
    app()
    await screen.findByText('Tela Hoje')
    await fila.adicionar('registrar_recebimento', (id, hora) => ({ p_id: id, p_valor: 100, p_hora_celular: hora }))
    await fila.processar()
    expect(screen.queryByRole('region', { name: 'Avisos para a equipe' })).not.toBeInTheDocument()
  })
})
