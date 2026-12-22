// Edge Function "email": o e-mail da empresa (falecom, Locaweb) dentro do app, só para administrador.
// - testar: faz login no SMTP e no IMAP e devolve ok (para conferir a senha depois de cadastrada)
// - enviar: manda um e-mail de texto pelo SMTP (465, TLS) e guarda uma cópia na pasta Enviados pelo IMAP (993)
// - pastas / criar_pasta; listar (por pasta, com busca; sem marcar como lidas); ler (texto; marca lida); anexo (base64)
// - mover, apagar (vai para a Lixeira; na Lixeira apaga de vez), marcar (lida/não lida/sinalizada), contagens (não lidas)
// Segredos (Supabase → Edge Functions → Secrets): EMAIL_USUARIO, EMAIL_SENHA; opcionais EMAIL_HOST
// (padrão email-ssl.com.br) e EMAIL_NOME (nome do remetente; padrão: nome da empresa no cadastro).
// A senha nunca vai para o navegador nem para o repositório.
import { createClient } from 'npm:@supabase/supabase-js@2'
import {
  apagarEmails, apagarPasta, juntarEnviados, apagarRascunho, baixarAnexo, coletarEnderecos, criarPasta, guardarRascunho, renomearPasta, guardarEnviado, Imap, lerEmail, contarNaoLidas, listarCaixa, listarPastas, marcarEmails, moverEmails, smtp,
} from '../_shared/correio.ts'
import { erroAmigavel, montarMensagem, validarPedidoEmail } from '../_shared/email.ts'

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}
const resposta = (corpo: unknown, status = 200) =>
  new Response(JSON.stringify(corpo), { status, headers: { ...cors, 'Content-Type': 'application/json' } })

// ---------------------------------------------------------------- pedido
Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  if (req.method !== 'POST') return resposta({ erro: 'Método não permitido.' }, 405)

  const servico = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
    auth: { persistSession: false, autoRefreshToken: false },
  })
  const token = (req.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '')
  const { data: quem } = await servico.auth.getUser(token)
  if (!quem?.user) return resposta({ erro: 'Faça login de novo.' }, 401)
  const { data: admin } = await servico.from('usuario').select('empresa_id, perfil, ativo').eq('id', quem.user.id).maybeSingle()
  if (!admin || admin.perfil !== 'admin' || !admin.ativo) return resposta({ erro: 'Só administrador.' }, 403)

  let corpo: unknown
  try { corpo = await req.json() } catch { return resposta({ erro: 'Pedido inválido.' }, 400) }
  const v = validarPedidoEmail(corpo)
  if ('erro' in v) return resposta({ erro: v.erro }, 400)
  const p = v.pedido

  const usuario = Deno.env.get('EMAIL_USUARIO')?.trim() ?? ''
  const senha = Deno.env.get('EMAIL_SENHA') ?? ''
  const host = Deno.env.get('EMAIL_HOST')?.trim() || 'email-ssl.com.br'
  if (!usuario || !senha) return resposta({ erro: 'E-mail não configurado: falta cadastrar EMAIL_USUARIO e EMAIL_SENHA no Supabase.' }, 503)

  try {
    if (p.acao === 'testar') {
      await smtp(host, usuario, senha)
      const imap = await Imap.entrar(host, usuario, senha)
      await imap.sair()
      return resposta({ ok: true, email: usuario })
    }

    if (p.acao === 'enviar' || p.acao === 'salvar_rascunho' || p.acao === 'guardar_enviado') {
      let nomeDe = Deno.env.get('EMAIL_NOME')?.trim() ?? ''
      if (!nomeDe) {
        const { data: emp } = await servico.from('empresa').select('nome').eq('id', admin.empresa_id).maybeSingle()
        nomeDe = emp?.nome ?? usuario
      }
      const base = {
        de: usuario, nomeDe, para: p.para, cc: p.cc, assunto: p.assunto, texto: p.texto, html: p.html, data: new Date(),
        messageId: `<${crypto.randomUUID()}@${usuario.split('@')[1]}>`, respondeA: p.responde_a, anexos: p.anexos,
      }
      if (p.acao === 'salvar_rascunho') {
        await guardarRascunho(host, usuario, senha, montarMensagem({ ...base, ccoRascunho: p.cco }), p.rascunho_uid)
        return resposta({ ok: true })
      }
      const mensagem = montarMensagem(base)   // Cco nunca vai no cabeçalho enviado: só no RCPT (e na cópia de Enviados, para saber)
      const copiaDeEnviados = p.cco.length ? montarMensagem({ ...base, ccoRascunho: p.cco }) : mensagem
      if (p.acao === 'guardar_enviado') {
        // U115: "Tentar guardar de novo" depois de uma cópia que falhou (não envia de novo)
        await guardarEnviado(host, usuario, senha, copiaDeEnviados)
        return resposta({ ok: true })
      }
      await smtp(host, usuario, senha, { para: [...p.para, ...p.cc, ...p.cco], mensagem })
      let copia = false
      let erroCopia: string | null = null
      try {
        await guardarEnviado(host, usuario, senha, copiaDeEnviados)
        copia = true
      } catch (e) {
        console.error('cópia em Enviados', e)
        // U115: a tela mostra o motivo (o envio já foi; só a cópia faltou)
        erroCopia = (e instanceof Error ? e.message : String(e)).replace(/[\r\n]+/g, ' ').slice(0, 200)
      }
      if (p.rascunho_uid) {
        try { await apagarRascunho(host, usuario, senha, p.rascunho_uid) } catch (e) { console.error('tirar rascunho', e) }
      }
      return resposta({ ok: true, copia_enviados: copia, ...(erroCopia ? { erro_copia: erroCopia } : {}) })
    }

    switch (p.acao) {
      case 'pastas': return resposta(await listarPastas(host, usuario, senha))
      case 'juntar_enviados': return resposta({ ok: true, ...(await juntarEnviados(host, usuario, senha)) })
      case 'enderecos': return resposta({ enderecos: await coletarEnderecos(host, usuario, senha), conta: usuario })
      case 'criar_pasta': return resposta({ ok: true, nome: await criarPasta(host, usuario, senha, p.nome) })
      case 'renomear_pasta': return resposta({ ok: true, nome: await renomearPasta(host, usuario, senha, p.pasta, p.nome) })
      case 'apagar_pasta': return resposta({ ok: true, ...(await apagarPasta(host, usuario, senha, p.pasta)) })
      case 'listar': return resposta(await listarCaixa(host, usuario, senha, p.pasta, p.busca, p.antes_de, p.filtro))
      case 'ler': {
        const msg = await lerEmail(host, usuario, senha, p.pasta, p.uid)
        return msg ? resposta(msg) : resposta({ erro: 'Essa mensagem não está mais nesta pasta.' }, 404)
      }
      case 'anexo': {
        const a = await baixarAnexo(host, usuario, senha, p.pasta, p.uid, p.indice)
        return a ? resposta(a) : resposta({ erro: 'Anexo não encontrado.' }, 404)
      }
      case 'mover': await moverEmails(host, usuario, senha, p.pasta, p.uids, p.destino); return resposta({ ok: true })
      case 'apagar': return resposta({ ok: true, ...(await apagarEmails(host, usuario, senha, p.pasta, p.uids)) })
      case 'marcar': await marcarEmails(host, usuario, senha, p.pasta, p.uids, p.marca); return resposta({ ok: true })
      case 'contagens': return resposta(await contarNaoLidas(host, usuario, senha))
    }
  } catch (e) {
    console.error('email', p.acao, e instanceof Error ? e.message.replace(senha, '***') : e)
    return resposta({ erro: erroAmigavel(e) }, 502)
  }
})
