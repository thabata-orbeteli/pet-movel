-- 0050 · Brecha B2 da T62 (R45): os gatilhos de mês fechado (atendimento, item e valor) rodam antes da RLS e
-- respondiam "O mês … está fechado" a quem nem pode escrever na empresa da linha: admin de outra empresa,
-- celular perdido (sessão apagada) e usuário desativado, bastando o id da empresa ou de um atendimento.
-- Agora, quem escreve pela API (auth.uid() presente) e não é da empresa da linha passa direto pelo gatilho e a
-- RLS recusa. A equipe da própria empresa continua recebendo "mês fechado" (as funções da van escrevem por
-- security definer e precisam dessa trava; saber se o mês da própria empresa fechou não é dado de valor).
-- PROVISÓRIA (D-079): ver docs/decisoes-pendentes.md.

create or replace function priv.recusar_mes_fechado(p_empresa uuid, p_data date) returns void
language plpgsql volatile set search_path = '' as $$
begin
  if p_data is null then
    return;
  end if;
  -- acesso encerrado no meio da chamada (sessão apagada, desativado): a escrita pode já ter passado pela
  -- permissão com a leitura de antes; recusa aqui, sem olhar o mês
  if auth.uid() is not null and priv.empresa_id() is null then
    raise exception 'Sem permissão' using errcode = '42501';
  end if;
  if auth.uid() is not null and priv.empresa_id() is distinct from p_empresa then
    return;   -- não é da empresa da linha: a RLS recusa, sem dizer nada do mês
  end if;
  perform pg_advisory_xact_lock_shared(priv.chave_mes(p_empresa, p_data));
  if priv.mes_fechado(p_empresa, p_data) then
    raise exception 'O mês % está fechado: reabra o mês para alterar', to_char(p_data, 'MM/YYYY') using errcode = '22023';
  end if;
end $$;
revoke execute on function priv.recusar_mes_fechado(uuid, date) from public, anon, authenticated;
