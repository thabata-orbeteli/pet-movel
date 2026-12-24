import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import * as dados from '../dados/email'
import Email from './Email'

vi.mock('../dados/email')
const d = vi.mocked(dados)

beforeEach(() => {
  vi.resetAllMocks()
  d.listarPastas.mockResolvedValue({ separador: '.', pastas: [
    { nome: 'INBOX', rotulo: 'Caixa de entrada', especial: 'entrada', selecionavel: true },
    { nome: 'INBOX.Trash', rotulo: 'Lixeira', especial: 'lixeira', selecionavel: true },
    { nome: 'INBOX.Clientes', rotulo: 'Clientes', especial: null, selecionavel: true },
  ] })
  d.moverEmails.mockResolvedValue({ ok: true })
  d.carregarContatosApp.mockResolvedValue([{ nome: 'Ana Souza', email: 'ana@exemplo.com', origem: 'cliente Ana' }])
  d.listarEnderecos.mockResolvedValue({ conta: 'falecom@exemplo.com', enderecos: [{ nome: 'Contador', email: 'contador@exemplo.com', vezes: 3 }] })
  d.lerAssinatura.mockResolvedValue(null)
  d.listarRespostasProntas.mockResolvedValue([{ id: 'r1', titulo: 'Segue a fatura', texto: 'Segue a fatura do mês.' }])
  d.salvarRespostaPronta.mockResolvedValue()
  d.listarContatosEmail.mockResolvedValue([
    { id: 'k1', nome: 'Fiscal', email: 'fiscal@contab.com', grupo: 'Contabilidade' },
    { id: 'k2', nome: 'Folha', email: 'folha@contab.com', grupo: 'Contabilidade' },
  ])
  d.apagarEmails.mockResolvedValue({ ok: true, definitivo: false })
  d.criarPasta.mockResolvedValue({ ok: true, nome: 'INBOX.Fornecedores' })
  d.listarEmails.mockResolvedValue({
    total: 2, mais: false, mensagens: [
      { uid: 9, de: { nome: 'Maria', email: 'maria@exemplo.com' }, assunto: 'Horário de sábado', data: '2026-12-14T13:05:00Z', lido: false, tamanho: 10 },
      { uid: 7, de: { nome: '', email: 'jose@exemplo.com' }, assunto: '', data: null, lido: true, tamanho: 10 },
    ],
  })
  d.lerEmail.mockResolvedValue({
    uid: 9, de: { nome: 'Maria', email: 'maria@exemplo.com' }, para: 'falecom', assunto: 'Horário de sábado',
    data: '2026-12-14T13:05:00Z', message_id: '<m9@exemplo.com>', texto: 'Tem horário sábado?', anexos: [{ indice: 0, nome: 'foto.jpg', tipo: 'image/jpeg', tamanho: 2048 }],
  })
  d.enviarEmail.mockResolvedValue({ ok: true, copia_enviados: true })
})

describe('E-mail da empresa no app', () => {
  it('lista a caixa, abre a mensagem e responde na mesma conversa', async () => {
    const u = userEvent.setup()
    render(<Email />)
    const caixa = within(screen.getByRole('region', { name: 'Caixa de entrada' }))
    expect(await caixa.findByText('Maria')).toBeInTheDocument()
    expect(caixa.getByText('jose@exemplo.com')).toBeInTheDocument()
    expect(caixa.getByText('(sem assunto)')).toBeInTheDocument()

    await u.click(caixa.getByRole('button', { name: /Maria/ }))
    const msg = within(await screen.findByRole('article', { name: 'Mensagem' }))
    expect(d.lerEmail).toHaveBeenCalledWith(9, 'INBOX')
    expect(msg.getByText('Tem horário sábado?')).toBeInTheDocument()
    expect(within(msg.getByRole('region', { name: 'Anexos' })).getByRole('button', { name: 'Baixar foto.jpg (2 KB)' })).toBeInTheDocument()
    expect(msg.getByRole('toolbar', { name: 'Ações da mensagem' })).toBeInTheDocument()

    await u.click(msg.getByRole('button', { name: 'Responder' }))
    const form = within(screen.getByRole('region', { name: 'Escrever e-mail' }))
    expect(form.getByLabelText('Para')).toHaveValue('maria@exemplo.com')
    expect(form.getByLabelText('Assunto')).toHaveValue('Re: Horário de sábado')
    const texto = form.getByLabelText('Mensagem')
    await u.click(texto)
    await u.keyboard('Temos sim!')
    await u.click(form.getByRole('button', { name: 'Enviar' }))
    expect(d.enviarEmail).toHaveBeenCalledWith(expect.objectContaining({
      para: 'maria@exemplo.com', assunto: 'Re: Horário de sábado', responde_a: '<m9@exemplo.com>',
    }))
    const enviado = d.enviarEmail.mock.calls[0][0]
    expect(enviado.texto).toContain('Temos sim!')
    expect(enviado.texto).toContain('> Tem horário sábado?')
    expect(enviado.html).toContain('Temos sim!')
    expect(await screen.findByRole('status')).toHaveTextContent('Enviado para maria@exemplo.com.')
  })

  it('erro da Locaweb aparece para o Carlos', async () => {
    d.listarEmails.mockRejectedValue(new Error('A Locaweb recusou o login do e-mail: confira a senha nos segredos do Supabase.'))
    render(<Email />)
    expect(await screen.findByRole('alert')).toHaveTextContent('recusou o login')
  })

  it('escrever um e-mail novo: sugere contatos no Para, aceita Cc/Cco e mostra o erro do servidor', async () => {
    d.enviarEmail.mockRejectedValueOnce(new Error('E-mail inválido: errado@x'))
    const u = userEvent.setup()
    render(<Email />)
    await screen.findByText('Maria')
    await u.click(screen.getByRole('button', { name: 'Escrever' }))
    const form = within(screen.getByRole('region', { name: 'Escrever e-mail' }))
    await u.type(form.getByRole('combobox', { name: 'Para' }), 'an')
    await u.click(await form.findByRole('option', { name: /Ana Souza/ }))
    expect(form.getByRole('combobox', { name: 'Para' })).toHaveValue('ana@exemplo.com, ')
    await u.type(form.getByRole('combobox', { name: 'Para' }), 'contad')
    expect(form.getByRole('option', { name: /contador@exemplo\.com · já trocou e-mail/ })).toBeInTheDocument()
    await u.keyboard('{Enter}')
    expect(form.getByRole('combobox', { name: 'Para' })).toHaveValue('ana@exemplo.com, contador@exemplo.com, ')
    await u.click(form.getByRole('button', { name: 'Adicionar Cc / Cco' }))
    await u.type(form.getByRole('combobox', { name: 'Cco (cópia oculta)' }), 'errado@x')
    await u.type(form.getByLabelText('Assunto'), 'Oi')
    await u.type(form.getByLabelText('Mensagem'), 'Teste')
    await u.click(form.getByRole('button', { name: 'Enviar' }))
    expect(d.enviarEmail).toHaveBeenCalledWith(expect.objectContaining({ para: 'ana@exemplo.com, contador@exemplo.com, ', cco: 'errado@x' }))
    expect(await form.findByRole('alert')).toHaveTextContent('E-mail inválido: errado@x')
  })

  it('responder a todos põe os outros em Cc (menos a própria conta) e encaminhar leva os anexos', async () => {
    d.lerEmail.mockResolvedValue({
      uid: 9, de: { nome: 'Maria', email: 'maria@exemplo.com' }, para: '', assunto: 'Horário', data: null, message_id: '<m9@x.com>',
      texto: 'Oi', anexos: [{ indice: 0, nome: 'foto.jpg', tipo: 'image/jpeg', tamanho: 3 }], html: null,
      para_lista: [{ nome: '', email: 'falecom@exemplo.com' }, { nome: 'Jo', email: 'jo@exemplo.com' }], cc: [{ nome: '', email: 'li@exemplo.com' }], cco: [],
    })
    d.baixarAnexo.mockResolvedValue({ nome: 'foto.jpg', tipo: 'image/jpeg', base64: 'AAAA' })
    d.lerAssinatura.mockResolvedValue('Carlos')
    const u = userEvent.setup()
    render(<Email />)
    await u.click(await screen.findByRole('button', { name: /Maria/ }))
    await u.click(await screen.findByRole('button', { name: 'Responder a todos' }))
    let form = within(screen.getByRole('region', { name: 'Escrever e-mail' }))
    expect(form.getByRole('combobox', { name: 'Para' })).toHaveValue('maria@exemplo.com')
    expect(form.getByRole('combobox', { name: 'Cc' })).toHaveValue('jo@exemplo.com, li@exemplo.com')
    expect(form.getByLabelText('Mensagem').innerHTML).toMatch(/^<br><br>-- <br>Carlos<br><br>Maria escreveu:<br>&gt; Oi$/)
    await u.click(form.getByRole('button', { name: 'Cancelar' }))

    await u.click(screen.getByRole('button', { name: 'Encaminhar' }))
    form = within(await screen.findByRole('region', { name: 'Escrever e-mail' }))
    expect(form.getByLabelText('Assunto')).toHaveValue('Fwd: Horário')
    expect(form.getByText('foto.jpg (1 KB)')).toBeInTheDocument()
    expect(d.baixarAnexo).toHaveBeenCalledWith(9, 0, 'INBOX')
  })

  it('salvar rascunho e, na pasta Rascunhos, abrir continua a escrita; enviar tira o rascunho', async () => {
    d.listarPastas.mockResolvedValue({ separador: '.', pastas: [
      { nome: 'INBOX', rotulo: 'Caixa de entrada', especial: 'entrada', selecionavel: true },
      { nome: 'INBOX.Drafts', rotulo: 'Rascunhos', especial: 'rascunhos', selecionavel: true },
    ] })
    d.salvarRascunho.mockResolvedValue({ ok: true })
    const u = userEvent.setup()
    render(<Email />)
    await screen.findByText('Maria')
    await u.click(screen.getByRole('button', { name: 'Escrever' }))
    let form = within(screen.getByRole('region', { name: 'Escrever e-mail' }))
    await u.type(form.getByLabelText('Assunto'), 'Meio pronto')
    await u.click(form.getByRole('button', { name: 'Salvar rascunho' }))
    expect(d.salvarRascunho).toHaveBeenCalledWith(expect.objectContaining({ assunto: 'Meio pronto', rascunho_uid: null }))
    expect(await screen.findByRole('status')).toHaveTextContent('Rascunho salvo em Rascunhos.')

    d.lerEmail.mockResolvedValue({
      uid: 4, de: { nome: '', email: 'falecom@exemplo.com' }, para: '', assunto: 'Meio pronto', data: null, message_id: null,
      texto: 'começo', anexos: [], html: null, para_lista: [{ nome: '', email: 'ana@exemplo.com' }], cc: [], cco: [{ nome: '', email: 'oculto@exemplo.com' }],
    })
    await u.click(screen.getByRole('button', { name: 'Rascunhos' }))
    await u.click(await screen.findByRole('button', { name: /Maria/ }))
    form = within(await screen.findByRole('region', { name: 'Escrever e-mail' }))
    expect(form.getByRole('heading', { name: 'Continuar rascunho' })).toBeInTheDocument()
    expect(form.getByRole('combobox', { name: 'Cco (cópia oculta)' })).toHaveValue('oculto@exemplo.com')
    await u.click(form.getByRole('button', { name: 'Enviar' }))
    expect(d.enviarEmail).toHaveBeenCalledWith(expect.objectContaining({ para: 'ana@exemplo.com', rascunho_uid: 4 }))
  })

  it('assinatura: salva e entra no e-mail novo', async () => {
    d.salvarAssinatura.mockResolvedValue()
    const u = userEvent.setup()
    render(<Email />)
    await screen.findByText('Maria')
    await u.click(screen.getByRole('button', { name: /Ajustes/ }))
    await u.click(screen.getByRole('menuitem', { name: 'Assinatura' }))
    await u.type(screen.getByLabelText(/Assinatura \(vai no fim/), 'Carlos{Enter}Studio Pet Móvel')
    await u.click(screen.getByRole('button', { name: 'Salvar assinatura' }))
    expect(d.salvarAssinatura).toHaveBeenCalledWith('Carlos\nStudio Pet Móvel')
    await u.click(screen.getByRole('button', { name: 'Escrever' }))
    expect(screen.getByLabelText('Mensagem').innerHTML).toBe('<br><br>-- <br>Carlos<br>Studio Pet Móvel')
  })

  it('e-mail em HTML aparece numa moldura isolada, sem imagens de fora até pedir', async () => {
    d.lerEmail.mockResolvedValue({
      uid: 9, de: { nome: 'Loja', email: 'loja@exemplo.com' }, para: '', assunto: 'Promo', data: null, message_id: null,
      texto: 'Promo em texto', anexos: [], html: '<p>Promo <img src="https://rastreio.exemplo/p.gif"></p><script>alert(1)</script>',
      para_lista: [], cc: [], cco: [],
    })
    const u = userEvent.setup()
    render(<Email />)
    await u.click(await screen.findByRole('button', { name: /Maria/ }))
    const moldura = await screen.findByTitle('Mensagem formatada')
    expect(moldura).toHaveAttribute('sandbox', 'allow-popups allow-popups-to-escape-sandbox')
    expect(moldura.getAttribute('srcdoc')).toContain("img-src data:;")
    await u.click(screen.getByRole('button', { name: 'Mostrar imagens' }))
    expect(screen.getByTitle('Mensagem formatada').getAttribute('srcdoc')).toContain('img-src data: https: http:')
    await u.click(screen.getByRole('button', { name: 'Ver só o texto' }))
    expect(screen.getByText('Promo em texto')).toBeInTheDocument()
  })

  it('escolher mensagens e mover para uma pasta; apagar manda para a Lixeira', async () => {
    const u = userEvent.setup()
    render(<Email />)
    const caixa = within(screen.getByRole('region', { name: 'Caixa de entrada' }))
    await caixa.findByText('Maria')
    await u.click(caixa.getByRole('checkbox', { name: 'Escolher: Horário de sábado' }))
    const grupo = within(caixa.getByRole('group', { name: 'Escolhidas' }))
    await u.click(grupo.getByRole('button', { name: 'Mover' }))
    await u.click(screen.getByRole('combobox', { name: 'Mover para' }))
    await u.click(await grupo.findByRole('option', { name: /Clientes/ }))
    expect(d.moverEmails).toHaveBeenCalledWith([9], 'INBOX', 'INBOX.Clientes')
    expect(await screen.findByRole('status')).toHaveTextContent('Mensagem movida para Clientes.')
    expect(caixa.queryByText('Maria')).toBeNull()

    await u.click(caixa.getByRole('checkbox', { name: 'Escolher: (sem assunto)' }))
    await u.click(within(caixa.getByRole('group', { name: 'Escolhidas' })).getByRole('button', { name: 'Apagar' }))
    expect(d.apagarEmails).toHaveBeenCalledWith([7], 'INBOX')
    expect(await screen.findByRole('status')).toHaveTextContent('Mensagem foi para a Lixeira.')
  })

  it('na Lixeira, apagar pede confirmação e apaga de vez', async () => {
    d.apagarEmails.mockResolvedValue({ ok: true, definitivo: true })
    const u = userEvent.setup()
    render(<Email />)
    await u.click(await screen.findByRole('button', { name: 'Lixeira' }))
    expect(d.listarEmails).toHaveBeenLastCalledWith('INBOX.Trash', { busca: '' })
    const caixa = within(screen.getByRole('region', { name: 'Lixeira' }))
    await u.click(await caixa.findByRole('checkbox', { name: 'Escolher: Horário de sábado' }))
    await u.click(caixa.getByRole('button', { name: 'Apagar de vez' }))
    expect(d.apagarEmails).not.toHaveBeenCalled()
    await u.click(caixa.getByRole('button', { name: 'Confirmar: apagar de vez' }))
    expect(d.apagarEmails).toHaveBeenCalledWith([9], 'INBOX.Trash')
  })

  it('busca na pasta e cria pasta nova', async () => {
    const u = userEvent.setup()
    render(<Email />)
    await screen.findByText('Maria')
    await u.type(screen.getByRole('searchbox', { name: 'Buscar' }), 'cobrança{Enter}')
    expect(d.listarEmails).toHaveBeenLastCalledWith('INBOX', { busca: 'cobrança' })
    await u.click(screen.getByRole('button', { name: 'Nova pasta' }))
    await u.type(screen.getByLabelText('Nome da pasta'), 'Fornecedores')
    await u.click(screen.getByRole('button', { name: 'Criar' }))
    expect(d.criarPasta).toHaveBeenCalledWith('Fornecedores')
    expect(await screen.findByRole('status')).toHaveTextContent('Pasta Fornecedores criada.')
    expect(d.listarPastas).toHaveBeenCalledTimes(2)
  })

  it('anexa arquivo no e-mail novo', async () => {
    const u = userEvent.setup()
    render(<Email />)
    await screen.findByText('Maria')
    await u.click(screen.getByRole('button', { name: 'Escrever' }))
    const form = within(screen.getByRole('region', { name: 'Escrever e-mail' }))
    await u.type(form.getByLabelText('Para'), 'ana@exemplo.com')
    await u.type(form.getByLabelText('Assunto'), 'Recibo')
    await u.type(form.getByLabelText('Mensagem'), 'Segue')
    await u.upload(form.getByLabelText(/Anexar arquivos/), new File(['%PDF'], 'recibo.pdf', { type: 'application/pdf' }))
    expect(await form.findByText('recibo.pdf (1 KB)')).toBeInTheDocument()
    await u.click(form.getByRole('button', { name: 'Enviar' }))
    expect(d.enviarEmail).toHaveBeenCalledWith(expect.objectContaining({
      para: 'ana@exemplo.com', anexos: [{ nome: 'recibo.pdf', tipo: 'application/pdf', base64: btoa('%PDF') }],
    }))
  })

  it('pasta do usuário: renomear e apagar (com confirmação); pasta do sistema não mostra os botões', async () => {
    d.renomearPasta.mockResolvedValue({ ok: true, nome: 'INBOX.Clientes VIP' })
    d.apagarPasta.mockResolvedValue({ ok: true, movidas_para_lixeira: 2 })
    const u = userEvent.setup()
    render(<Email />)
    await screen.findByText('Maria')
    expect(screen.queryByRole('button', { name: 'Renomear pasta' })).toBeNull()
    await u.click(screen.getByRole('button', { name: 'Clientes' }))
    await u.click(await screen.findByRole('button', { name: 'Renomear pasta' }))
    const nome = screen.getByLabelText('Novo nome')
    await u.clear(nome)
    await u.type(nome, 'Clientes VIP')
    await u.click(screen.getByRole('button', { name: 'Salvar' }))
    expect(d.renomearPasta).toHaveBeenCalledWith('INBOX.Clientes', 'Clientes VIP')
    expect(await screen.findByRole('status')).toHaveTextContent('Pasta renomeada para Clientes VIP.')

    await u.click(screen.getByRole('button', { name: 'Apagar pasta' }))
    expect(d.apagarPasta).not.toHaveBeenCalled()
    await u.click(screen.getByRole('button', { name: 'Confirmar: apagar pasta' }))
    expect(d.apagarPasta).toHaveBeenCalledWith('INBOX.Clientes VIP')
    expect(await screen.findByRole('status')).toHaveTextContent('Pasta Clientes VIP apagada; 2 mensagens foram para a Lixeira.')
    expect(d.listarEmails).toHaveBeenLastCalledWith('INBOX', { busca: '' })
  })

  it('agenda de contatos: o grupo Contabilidade põe todos os e-mails no Para; cadastrar contato novo e salvar remetente', async () => {
    d.salvarContatoEmail.mockResolvedValue()
    const u = userEvent.setup()
    render(<Email />)
    await screen.findByText('Maria')
    await u.click(screen.getByRole('button', { name: 'Escrever' }))
    const form = within(screen.getByRole('region', { name: 'Escrever e-mail' }))
    await u.type(form.getByRole('combobox', { name: 'Para' }), 'contab')
    await u.click(await form.findByRole('option', { name: /Contabilidade \(todos\)/ }))
    expect(form.getByRole('combobox', { name: 'Para' })).toHaveValue('fiscal@contab.com, folha@contab.com, ')
    await u.click(form.getByRole('button', { name: 'Cancelar' }))

    await u.click(screen.getByRole('button', { name: /Ajustes/ }))
    await u.click(screen.getByRole('menuitem', { name: 'Contatos' }))
    const agenda = within(screen.getByRole('region', { name: 'Contatos de e-mail' }))
    expect(agenda.getByRole('heading', { name: 'Contabilidade' })).toBeInTheDocument()
    await u.click(agenda.getByRole('button', { name: '+ Contato' }))
    await u.type(agenda.getByLabelText('Nome'), 'Contas a pagar')
    await u.type(agenda.getByLabelText('E-mail'), 'Pagar@Contab.com')
    await u.click(agenda.getByRole('combobox', { name: 'Grupo (opcional)' }))
    await u.click(await agenda.findByRole('option', { name: /Contabilidade/ }))
    await u.click(agenda.getByRole('button', { name: 'Salvar contato' }))
    expect(d.salvarContatoEmail).toHaveBeenCalledWith({ nome: 'Contas a pagar', email: 'Pagar@Contab.com', grupo: 'Contabilidade' })
    await u.click(agenda.getByRole('button', { name: 'Fechar' }))

    await u.click(screen.getByRole('button', { name: /Maria/ }))
    await u.click(await screen.findByRole('button', { name: 'Salvar nos contatos' }))
    expect(within(screen.getByRole('region', { name: 'Contatos de e-mail' })).getByLabelText('E-mail')).toHaveValue('maria@exemplo.com')
  })

  it('"É spam" manda para a pasta Spam; dentro do Spam, "Não é spam" volta para a entrada', async () => {
    d.listarPastas.mockResolvedValue({ separador: '.', pastas: [
      { nome: 'INBOX', rotulo: 'Caixa de entrada', especial: 'entrada', selecionavel: true },
      { nome: 'INBOX.Spam', rotulo: 'Spam', especial: 'spam', selecionavel: true },
    ] })
    const u = userEvent.setup()
    render(<Email />)
    const caixa = within(screen.getByRole('region', { name: 'Caixa de entrada' }))
    await caixa.findByText('Maria')
    await u.click(await caixa.findByRole('checkbox', { name: 'Escolher: Horário de sábado' }))
    await u.click(await caixa.findByRole('button', { name: 'É spam' }))
    expect(d.moverEmails).toHaveBeenCalledWith([9], 'INBOX', 'INBOX.Spam')
    expect(await screen.findByRole('status')).toHaveTextContent('Mensagem no Spam.')

    await u.click(screen.getByRole('button', { name: 'Spam' }))
    const spam = within(screen.getByRole('region', { name: 'Spam' }))
    await u.click(await spam.findByRole('checkbox', { name: 'Escolher: Horário de sábado' }))
    await u.click(spam.getByRole('button', { name: 'Não é spam' }))
    expect(d.moverEmails).toHaveBeenLastCalledWith([9], 'INBOX.Spam', 'INBOX')
  })

  it('não lidas por pasta, filtro, selecionar todas, marcar lida/sinalizar em lote e imprimir', async () => {
    d.contarNaoLidas.mockResolvedValue({ nao_lidas: { INBOX: 3, 'INBOX.Clientes': 1 } })
    d.marcarEmails.mockResolvedValue({ ok: true })
    const imprimir = vi.spyOn(window, 'print').mockImplementation(() => {})
    const u = userEvent.setup()
    render(<Email />)
    const pastas = within(screen.getByRole('navigation', { name: 'Pastas' }))
    expect(await pastas.findByLabelText('3 não lidas')).toBeInTheDocument()
    expect(pastas.getByLabelText('1 não lidas')).toBeInTheDocument()

    const caixa = within(screen.getByRole('region', { name: 'Caixa de entrada' }))
    await caixa.findByText('Maria')
    await u.click(caixa.getByRole('button', { name: 'Não lidas' }))
    expect(d.listarEmails).toHaveBeenLastCalledWith('INBOX', { busca: '', filtro: 'nao_lidas' })
    await u.click(caixa.getByRole('button', { name: 'Todas' }))
    await caixa.findByText('Maria')

    await u.click(caixa.getByRole('checkbox', { name: 'Selecionar todas' }))
    const grupo = within(caixa.getByRole('group', { name: 'Escolhidas' }))
    expect(grupo.getByText('2 escolhidas')).toBeInTheDocument()
    await u.click(grupo.getByRole('button', { name: 'Marcar como lida' }))
    expect(d.marcarEmails).toHaveBeenCalledWith([9, 7], 'INBOX', 'lida')
    expect(await screen.findByRole('status')).toHaveTextContent('2 marcadas como lida.')

    await u.click(caixa.getByRole('checkbox', { name: 'Escolher: Horário de sábado' }))
    await u.click(within(caixa.getByRole('group', { name: 'Escolhidas' })).getByRole('button', { name: 'Sinalizar' }))
    expect(d.marcarEmails).toHaveBeenLastCalledWith([9], 'INBOX', 'sinalizada')
    expect(await caixa.findByLabelText('sinalizada')).toBeInTheDocument()

    await u.click(caixa.getByRole('button', { name: /Maria/ }))
    const msg = within(await screen.findByRole('article', { name: 'Mensagem' }))
    await u.click(msg.getByRole('button', { name: 'Tirar sinal' }))
    expect(d.marcarEmails).toHaveBeenLastCalledWith([9], 'INBOX', 'sem_sinal')
    await u.click(msg.getByRole('button', { name: 'Imprimir' }))
    expect(imprimir).toHaveBeenCalled()
    imprimir.mockRestore()
  })
  it('respostas prontas: cadastra e insere no e-mail antes da assinatura', async () => {
    d.lerAssinatura.mockResolvedValue('Carlos')
    const u = userEvent.setup()
    render(<Email />)
    await screen.findByText('Maria')
    await u.click(screen.getByRole('button', { name: /Ajustes/ }))
    await u.click(screen.getByRole('menuitem', { name: 'Respostas prontas' }))
    const painel = within(screen.getByRole('region', { name: 'Respostas prontas' }))
    expect(await painel.findByText('Segue a fatura')).toBeInTheDocument()
    await u.click(painel.getByRole('button', { name: '+ Resposta pronta' }))
    await u.type(painel.getByLabelText('Título'), 'Horários')
    await u.type(painel.getByLabelText('Texto'), 'Temos horário na terça.')
    await u.click(painel.getByRole('button', { name: 'Salvar resposta pronta' }))
    expect(d.salvarRespostaPronta).toHaveBeenCalledWith({ titulo: 'Horários', texto: 'Temos horário na terça.' })
    await u.click(painel.getByRole('button', { name: 'Fechar' }))

    await u.click(screen.getByRole('button', { name: 'Escrever' }))
    const form = within(screen.getByRole('region', { name: 'Escrever e-mail' }))
    const barra = within(form.getByRole('toolbar', { name: 'Formatação' }))
    for (const b of ['Negrito', 'Itálico', 'Sublinhado', 'Lista com marcadores', 'Lista numerada', 'Cor vermelho', 'Tirar formatação'])
      expect(barra.getByRole('button', { name: b })).toBeInTheDocument()
    await u.selectOptions(form.getByLabelText('Inserir resposta pronta'), 'r1')
    expect(form.getByLabelText('Mensagem').innerHTML).toBe('Segue a fatura do mês.<br><br>-- <br>Carlos')
  })
  it('ações rápidas na linha: spam e apagar sem abrir; no celular pelo menu ⋯', async () => {
    d.listarPastas.mockResolvedValue({ separador: '.', pastas: [
      { nome: 'INBOX', rotulo: 'Caixa de entrada', especial: 'entrada', selecionavel: true },
      { nome: 'INBOX.Spam', rotulo: 'Spam', especial: 'spam', selecionavel: true },
    ] })
    d.marcarEmails.mockResolvedValue({ ok: true })
    const u = userEvent.setup()
    render(<Email />)
    const caixa = within(screen.getByRole('region', { name: 'Caixa de entrada' }))
    await caixa.findByText('Maria')
    // passar o mouse no remetente mostra o endereço
    expect(caixa.getByText('Maria').closest('[title]')).toHaveAttribute('title', 'maria@exemplo.com')
    expect(caixa.getByRole('tooltip', { hidden: true })).toHaveTextContent('maria@exemplo.com')
    const rapidas = within(await caixa.findByRole('group', { name: 'Ações rápidas: Horário de sábado' }))
    await u.click(rapidas.getByRole('button', { name: 'É spam: Horário de sábado' }))
    expect(d.moverEmails).toHaveBeenCalledWith([9], 'INBOX', 'INBOX.Spam')
    expect(d.lerEmail).not.toHaveBeenCalled()
    expect(await screen.findByRole('status')).toHaveTextContent('Mensagem no Spam.')

    await u.click(caixa.getByRole('button', { name: 'Mais ações: (sem assunto)' }))
    const menu = within(caixa.getByRole('menu', { name: 'Ações: (sem assunto)' }))
    expect(menu.getByRole('menuitem', { name: 'Marcar como não lida' })).toBeInTheDocument()
    await u.click(menu.getByRole('menuitem', { name: 'Apagar' }))
    expect(d.apagarEmails).toHaveBeenCalledWith([7], 'INBOX')
    expect(caixa.queryByRole('menu')).not.toBeInTheDocument()
  })
  it('U115: enviado sem cópia em Enviados avisa e deixa tentar guardar de novo, sem enviar outra vez', async () => {
    d.enviarEmail.mockResolvedValue({ ok: true, copia_enviados: false, erro_copia: 'IMAP: NO [TRYCREATE]' })
    d.guardarEnviado.mockResolvedValue({ ok: true })
    const u = userEvent.setup()
    render(<Email />)
    await u.click(await screen.findByRole('button', { name: 'Escrever' }))
    const form = within(screen.getByRole('region', { name: 'Escrever e-mail' }))
    await u.type(form.getByLabelText('Para'), 'ana@exemplo.com')
    await u.type(form.getByLabelText('Assunto'), 'Teste')
    await u.click(form.getByLabelText('Mensagem'))
    await u.keyboard('Oi')
    await u.click(form.getByRole('button', { name: 'Enviar' }))
    expect(await form.findByText(/foi enviado, mas a cópia não ficou em Enviados \(IMAP: NO \[TRYCREATE\]\)/)).toBeInTheDocument()
    expect(form.queryByRole('button', { name: 'Enviar' })).not.toBeInTheDocument()
    await u.click(form.getByRole('button', { name: 'Tentar guardar de novo' }))
    expect(d.guardarEnviado).toHaveBeenCalledWith(expect.objectContaining({ para: 'ana@exemplo.com', assunto: 'Teste', rascunho_uid: null }))
    expect(d.enviarEmail).toHaveBeenCalledTimes(1)
    expect(await screen.findByText(/Cópia guardada em Enviados/)).toBeInTheDocument()
  })

  it('U115: pasta de enviados repetida só aparece como aviso; juntar não apaga pasta', async () => {
    d.listarPastas.mockResolvedValue({ separador: '.', enviados_repetidas: ['INBOX.aenviados'], pastas: [
      { nome: 'INBOX', rotulo: 'Caixa de entrada', especial: 'entrada', selecionavel: true },
      { nome: 'INBOX.Sent', rotulo: 'Enviados', especial: 'enviados', selecionavel: true },
      { nome: 'INBOX.aenviados', rotulo: 'aenviados', especial: null, selecionavel: true },
    ] })
    d.juntarEnviados.mockResolvedValue({ ok: true, movidas: 3 })
    const u = userEvent.setup()
    render(<Email />)
    expect(await screen.findByText(/pasta de enviados repetida \(aenviados\)/)).toBeInTheDocument()
    expect(d.juntarEnviados).not.toHaveBeenCalled()
    await u.click(screen.getByRole('button', { name: 'Juntar em Enviados' }))
    expect(d.juntarEnviados).toHaveBeenCalledTimes(1)
    expect(await screen.findByText(/3 e-mails foram para Enviados/)).toBeInTheDocument()
    expect(d.apagarPasta).not.toHaveBeenCalled()
  })

  it('no celular as pastas ficam fechadas; o botão mostra a pasta atual, abre a lista e ela fecha ao escolher (Tata 24/12)', async () => {
    const u = userEvent.setup()
    render(<Email />)
    const botao = screen.getByRole('button', { name: 'Pastas: Caixa de entrada' })
    expect(botao).toHaveAttribute('aria-expanded', 'false')
    await u.click(botao)
    expect(botao).toHaveAttribute('aria-expanded', 'true')
    await u.click(await screen.findByRole('button', { name: /^Clientes/ }))
    expect(screen.getByRole('button', { name: 'Pastas: Clientes' })).toHaveAttribute('aria-expanded', 'false')
  })
})
