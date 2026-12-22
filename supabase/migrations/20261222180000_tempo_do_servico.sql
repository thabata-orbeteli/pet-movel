-- U97 (Tata 22/12) · "Peso na van" vira "Tempo do serviço" (minutos)
-- O Carlos preenche o tempo médio de cada serviço. A carga de cada pet na van passa a ser
-- (tempo do banho + soma dos tempos dos outros serviços) ÷ tempo do banho: banho + tosa = 2, banho + desembolo ≈ 1,6,
-- banho + unhas ≈ 1,4. servico.peso_capacidade continua (o resto do app e tempos_reais leem dele), agora calculado do tempo.

alter table public.servico add column tempo_min smallint not null default 0 check (tempo_min between 0 and 300);
comment on column public.servico.tempo_min is 'U97: tempo médio do serviço em minutos (capacidade da van e outras contas)';

-- Banho = serviço cujo nome começa com "banho" (o de menor ordem)
create or replace function priv.eh_banho(p_nome text) returns boolean
language sql immutable set search_path = '' as $$
  select priv.sem_acento_minusculo(p_nome) like 'banho%'
$$;
revoke all on function priv.eh_banho(text) from public;

create or replace function priv.recalcular_peso_servicos(p_empresa uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare v_banho numeric;
begin
  select nullif(s.tempo_min, 0) into v_banho from public.servico s
   where s.empresa_id = p_empresa and priv.eh_banho(s.nome)
   order by s.ordem, s.nome limit 1;
  v_banho := coalesce(v_banho, 40);
  update public.servico s
     set peso_capacidade = case when priv.eh_banho(s.nome) then 0 else least(5, round(s.tempo_min / v_banho, 1)) end
   where s.empresa_id = p_empresa
     and s.peso_capacidade is distinct from case when priv.eh_banho(s.nome) then 0 else least(5, round(s.tempo_min / v_banho, 1)) end;
end $$;
revoke all on function priv.recalcular_peso_servicos(uuid) from public;

create or replace function priv.servico_tempo_mudou() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform priv.recalcular_peso_servicos(new.empresa_id);
  return null;
end $$;
revoke all on function priv.servico_tempo_mudou() from public;
create trigger trg_servico_tempo after insert or update of tempo_min, nome on public.servico
  for each row execute function priv.servico_tempo_mudou();

-- Valores iniciais (editáveis)
update public.servico set tempo_min = case
    when priv.eh_banho(nome) then 40
    when priv.sem_acento_minusculo(nome) in ('tosa da raca', 'trimming', 'stripping') then 40
    when priv.sem_acento_minusculo(nome) = 'desembolo' then 25
    when priv.sem_acento_minusculo(nome) = 'corte de unhas' then 15
    when priv.sem_acento_minusculo(nome) = 'hidratacao' then 5
    else 0 end;
