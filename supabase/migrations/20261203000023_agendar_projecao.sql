-- 0023 · Projeção da agenda todo dia às 5h de Brasília (T26)
-- Usa pg_cron se o banco tiver a extensão (o Supabase tem). Sem ela, a migration só avisa: a projeção
-- continua rodando quando o Carlos abre o planejamento. 5h em Brasília = 8h UTC (sem horário de verão).
do $$
begin
  if not exists (select 1 from pg_available_extensions where name = 'pg_cron') then
    raise notice 'pg_cron não disponível: projeção diária não agendada (roda ao abrir o planejamento)';
    return;
  end if;
  begin
    create extension if not exists pg_cron with schema pg_catalog;
    -- reagendar sem duplicar
    perform cron.unschedule(jobid) from cron.job where jobname = 'projetar-agenda';
    perform cron.schedule('projetar-agenda', '0 8 * * *', 'select public.projetar_agenda()');
  exception when others then
    raise notice 'não foi possível agendar com o pg_cron (%): projeção diária não agendada', sqlerrm;
  end;
end $$;
