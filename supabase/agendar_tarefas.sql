-- Agenda as 3 tarefas diárias do banco no pg_cron (rodar no SQL Editor do Supabase).
-- Use quando Integrations → Cron não mostrar os jobs: antes, ligue a extensão pg_cron em Database → Extensions.
-- Pode rodar de novo: o mesmo nome substitui o job, sem duplicar.
select cron.schedule('projetar-agenda',  '0 8 * * *',  'select public.projetar_agenda()');        -- 5h00 de Brasília
select cron.schedule('limpar-historico', '0 7 * * *',  'select priv.limpar_historico()');         -- 4h00
select cron.schedule('avisos-vans',      '5 11 * * *', 'select priv.gerar_avisos_vans(null)');    -- 8h05
select jobname, schedule, active from cron.job order by jobname;
