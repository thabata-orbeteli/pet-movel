-- 0090 · Histórico de alterações sem os toques da van e guardado por 1 ano (S06, D-115.3)
-- Os toques ficam no próprio atendimento (atendimento_evento e as horas/situação do atendimento);
-- não precisam de linha no log. O log guarda 1 ano: uma limpeza diária apaga o que for mais velho.
--
-- * atendimento_evento continua com o gatilho trg_auditar (o teste de estrutura cobra), mas o gatilho
--   não grava nada para essa tabela.
-- * No atendimento, durante um toque (app.toque_van = 'sim'), não entram no log os campos que o toque
--   mexe: horas, situação, aviso ao Carlos e conflito. O resto (recado, itens feitos, G) continua no log.
--   A troca de van pelo Carlos não é toque, então continua no log (registrar_evento depende disso).

create or replace function priv.auditar() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_old   jsonb;
  v_new   jsonb;
  v_row   jsonb;
  v_emp   uuid;
  v_toque boolean;
  k       text;
begin
  if tg_table_name = 'atendimento_evento' then
    return coalesce(new, old);
  end if;

  v_old := case when tg_op in ('UPDATE', 'DELETE') then to_jsonb(old) end;
  v_new := case when tg_op in ('INSERT', 'UPDATE') then to_jsonb(new) end;
  v_row := coalesce(v_new, v_old);
  v_emp := coalesce(v_row ->> 'empresa_id',
                    case when tg_table_name = 'empresa' then v_row ->> 'id' end)::uuid;
  v_toque := tg_table_name = 'atendimento' and current_setting('app.toque_van', true) = 'sim';

  if tg_op = 'UPDATE' then
    for k in select jsonb_object_keys(v_new) loop
      if k not in ('updated_at') and (v_old -> k) is distinct from (v_new -> k)
         and not (v_toque and k in ('situacao', 'hora_a_caminho', 'hora_no_local', 'hora_iniciado',
                                    'hora_finalizado', 'hora_entregue', 'alerta_motivo', 'alerta_em',
                                    'conflito_conferir')) then
        insert into public.log_alteracao
          (empresa_id, tabela, registro_id, operacao, campo, valor_antigo, valor_novo, usuario_id)
        values
          (v_emp, tg_table_name, (v_row ->> 'id')::uuid, tg_op, k, v_old -> k, v_new -> k, priv.autor());
      end if;
    end loop;
  else
    insert into public.log_alteracao
      (empresa_id, tabela, registro_id, operacao, valor_antigo, valor_novo, usuario_id)
    values
      (v_emp, tg_table_name, (v_row ->> 'id')::uuid, tg_op, v_old, v_new, priv.autor());
  end if;

  return coalesce(new, old);
end $$;


-- Limpeza: apaga do log o que tem mais de 1 ano. Devolve quantas linhas saíram.
create function priv.limpar_historico() returns integer
language plpgsql security definer set search_path = '' as $$
declare
  v_n integer;
begin
  delete from public.log_alteracao where quando < now() - interval '1 year';
  get diagnostics v_n = row_count;
  return v_n;
end $$;
revoke execute on function priv.limpar_historico() from public, anon, authenticated;

-- Todo dia às 4h de Brasília (7h UTC), com pg_cron se houver (como a projeção da agenda, 0023)
do $$
begin
  if not exists (select 1 from pg_available_extensions where name = 'pg_cron') then
    raise notice 'pg_cron não disponível: limpeza diária do histórico não agendada';
    return;
  end if;
  begin
    create extension if not exists pg_cron with schema pg_catalog;
    perform cron.unschedule(jobid) from cron.job where jobname = 'limpar-historico';
    perform cron.schedule('limpar-historico', '0 7 * * *', 'select priv.limpar_historico()');
  exception when others then
    raise notice 'não foi possível agendar com o pg_cron (%): limpeza diária do histórico não agendada', sqlerrm;
  end;
end $$;
