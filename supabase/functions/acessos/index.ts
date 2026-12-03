// Edge Function "acessos": criar login, trocar senha e ativar/desativar, só para administrador.
// Usa a chave de serviço (SUPABASE_SERVICE_ROLE_KEY, que o Supabase injeta na função; nunca no front).
// Trocar senha ou desativar encerra as sessões abertas daquele login (celular perdido).
import { createClient } from 'npm:@supabase/supabase-js@2'
import {
  ERRO_BLOQUEIO, ERRO_DESBLOQUEIO, ERRO_SESSOES_DESATIVAR, ERRO_SESSOES_SENHA, loginParaEmail, validarPedido,
} from '../_shared/login.ts'

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}

function resposta(corpo: unknown, status = 200) {
  return new Response(JSON.stringify(corpo), { status, headers: { ...cors, 'Content-Type': 'application/json' } })
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  if (req.method !== 'POST') return resposta({ erro: 'Método não permitido.' }, 405)

  const url = Deno.env.get('SUPABASE_URL')!
  const servico = createClient(url, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
    auth: { persistSession: false, autoRefreshToken: false },
  })

  // Quem está pedindo? Tem de ser administrador ativo.
  const token = (req.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '')
  const { data: quem } = await servico.auth.getUser(token)
  if (!quem?.user) return resposta({ erro: 'Faça login de novo.' }, 401)
  const { data: admin } = await servico
    .from('usuario')
    .select('empresa_id, perfil, ativo')
    .eq('id', quem.user.id)
    .maybeSingle()
  if (!admin || admin.perfil !== 'admin' || !admin.ativo) return resposta({ erro: 'Só administrador.' }, 403)

  let corpo: unknown
  try {
    corpo = await req.json()
  } catch {
    return resposta({ erro: 'Pedido inválido.' }, 400)
  }
  const v = validarPedido(corpo)
  if ('erro' in v) return resposta({ erro: v.erro }, 400)
  const p = v.pedido

  // O alvo (senha/ativo) tem de ser da mesma empresa
  async function alvoDaEmpresa(id: string) {
    const { data } = await servico.from('usuario').select('id, empresa_id').eq('id', id).maybeSingle()
    return data?.empresa_id === admin!.empresa_id
  }

  if (p.acao === 'criar') {
    if (p.van_id) {
      const { data: van } = await servico.from('van').select('empresa_id').eq('id', p.van_id).maybeSingle()
      if (van?.empresa_id !== admin.empresa_id) return resposta({ erro: 'Van inválida.' }, 400)
    }
    const email = loginParaEmail(p.login)!
    const { data: novo, error } = await servico.auth.admin.createUser({ email, password: p.senha, email_confirm: true })
    if (error || !novo.user) {
      return resposta({ erro: /already/i.test(error?.message ?? '') ? 'Esse nome de acesso já existe.' : 'Não foi possível criar.' }, 400)
    }
    // Grava pelo banco com o administrador como autor (fica no log de alterações)
    const { error: e2 } = await servico.rpc('acesso_criar', {
      p_autor: quem.user.id, p_id: novo.user.id, p_login: p.login, p_nome: p.nome,
      p_perfil: p.perfil, p_van: p.van_id,
    })
    if (e2) {
      await servico.auth.admin.deleteUser(novo.user.id) // desfaz o login sem cadastro
      return resposta({ erro: 'Não foi possível criar o acesso.' }, 400)
    }
    return resposta({ id: novo.user.id })
  }

  if (!(await alvoDaEmpresa(p.usuario_id))) return resposta({ erro: 'Usuário não encontrado.' }, 404)

  if (p.acao === 'senha') {
    const { error } = await servico.auth.admin.updateUserById(p.usuario_id, { password: p.senha })
    if (error) return resposta({ erro: 'Não foi possível trocar a senha.' }, 400)
    const { error: e2 } = await servico.rpc('encerrar_sessoes', { p_usuario: p.usuario_id })
    if (e2) return resposta({ erro: ERRO_SESSOES_SENHA }, 500)
    await servico.rpc('acesso_registrar_senha', { p_autor: quem.user.id, p_usuario: p.usuario_id })
    return resposta({ ok: true })
  }

  // ativo
  if (p.usuario_id === quem.user.id && !p.ativo) return resposta({ erro: 'Você não pode desativar o próprio acesso.' }, 400)
  const { error } = await servico.rpc('acesso_mudar_ativo', {
    p_autor: quem.user.id, p_usuario: p.usuario_id, p_ativo: p.ativo,
  })
  if (error) return resposta({ erro: 'Não foi possível mudar o acesso.' }, 400)
  const { error: e3 } = await servico.auth.admin.updateUserById(p.usuario_id, {
    ban_duration: p.ativo ? 'none' : '876000h',
  })
  if (e3) return resposta({ erro: p.ativo ? ERRO_DESBLOQUEIO : ERRO_BLOQUEIO }, 500)
  if (!p.ativo) {
    const { error: e4 } = await servico.rpc('encerrar_sessoes', { p_usuario: p.usuario_id })
    if (e4) return resposta({ erro: ERRO_SESSOES_DESATIVAR }, 500)
  }
  return resposta({ ok: true })
})
