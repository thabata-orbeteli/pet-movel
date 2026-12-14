// Edge Function "email": o e-mail da empresa (falecom, Locaweb) dentro do app, só para administrador.
// - testar: faz login no SMTP e no IMAP e devolve ok (para conferir a senha depois de cadastrada)
// - enviar: manda um e-mail de texto pelo SMTP (465, TLS) e guarda uma cópia na pasta Enviados pelo IMAP (993)
// - listar: últimas mensagens da caixa de entrada (sem marcar como lidas); ler: uma mensagem como texto (marca lida)
// Segredos (Supabase → Edge Functions → Secrets): EMAIL_USUARIO, EMAIL_SENHA; opcionais EMAIL_HOST
// (padrão email-ssl.com.br) e EMAIL_NOME (nome do remetente; padrão: nome da empresa no cadastro).
// A senha nunca vai para o navegador nem para o repositório.
import { createClient } from 'npm:@supabase/supabase-js@2'
import { guardarEnviado, Imap, lerEmail, listarCaixa, smtp } from '../_shared/correio.ts'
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

    if (p.acao === 'enviar') {
      let nomeDe = Deno.env.get('EMAIL_NOME')?.trim() ?? ''
      if (!nomeDe) {
        const { data: emp } = await servico.from('empresa').select('nome').eq('id', admin.empresa_id).maybeSingle()
        nomeDe = emp?.nome ?? usuario
      }
      const mensagem = montarMensagem({
        de: usuario, nomeDe, para: p.para, assunto: p.assunto, texto: p.texto, data: new Date(),
        messageId: `<${crypto.randomUUID()}@${usuario.split('@')[1]}>`, respondeA: p.responde_a,
      })
      await smtp(host, usuario, senha, { para: p.para, mensagem })
      let copia = false
      try { copia = await guardarEnviado(host, usuario, senha, mensagem) } catch (e) { console.error('cópia em Enviados', e) }
      return resposta({ ok: true, copia_enviados: copia })
    }

    if (p.acao === 'listar') return resposta(await listarCaixa(host, usuario, senha, p.antes_de))

    const msg = await lerEmail(host, usuario, senha, p.uid)
    if (!msg) return resposta({ erro: 'Essa mensagem não está mais na caixa de entrada.' }, 404)
    return resposta(msg)
  } catch (e) {
    console.error('email', p.acao, e instanceof Error ? e.message.replace(senha, '***') : e)
    return resposta({ erro: erroAmigavel(e) }, 502)
  }
})
