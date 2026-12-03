-- 0047 · Vales (T57). Só admin lê.
-- - vale: prestador, dia, valor, origem 'caixa' (registrado pela van no caixa) ou 'carlos' (lançado pelo admin).
--   O vale do caixa nasce por gatilho do movimento_caixa tipo vale (um por movimento: reenvio não duplica),
--   no dia do caixa; os já lançados são copiados aqui.
-- - lancar_vale(prestador, data, valor, obs) e apagar_vale(vale, motivo): do admin. Apagar não apaga:
--   guarda quem, quando e por quê, e o vale deixa de descontar. Apagar um vale do caixa não mexe no caixa
--   (o dinheiro saiu): serve para vale lançado na pessoa errada, que o Carlos lança de novo na certa.
-- - O movimento de vale e o dia/van de um caixa com movimentos ficam fixos (o vale não diverge do caixa).
-- - resumo_semana passa a descontar da tabela vale (domingo conta na semana seguinte, como o resto).
-- PROVISÓRIA (D-073): ver docs/decisoes-pendentes.md.

create table public.vale (
  id                  uuid primary key default gen_random_uuid(),
  empresa_id          uuid not null default priv.empresa_id() references public.empresa(id),
  prestador_id        uuid not null references public.prestador(id),
  data                date not null,
  valor               numeric(10,2) not null check (valor > 0),
  origem              text not null check (origem in ('caixa', 'carlos')),
  movimento_caixa_id  uuid unique references public.movimento_caixa(id),
  obs                 text check (length(obs) <= 300),
  lancado_por         uuid references public.usuario(id),
  apagado_em          timestamptz,
  apagado_por         uuid references public.usuario(id),
  motivo_apagado      text check (length(motivo_apagado) <= 300),
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now(),
  check ((origem = 'caixa') = (movimento_caixa_id is not null)),
  check ((apagado_em is null) = (apagado_por is null)),
  check (apagado_em is null or nullif(btrim(motivo_apagado), '') is not null)
);
create index vale_data_idx on public.vale (empresa_id, data);
select priv.preparar_tabela('public.vale'::regclass);
select priv.politica_admin('public.vale'::regclass);
select priv.fk_empresa('public.vale'::regclass, 'prestador_id', 'public.prestador'::regclass);
select priv.fk_empresa('public.vale'::regclass, 'movimento_caixa_id', 'public.movimento_caixa'::regclass);
select priv.fk_empresa('public.vale'::regclass, 'lancado_por', 'public.usuario'::regclass);
select priv.fk_empresa('public.vale'::regclass, 'apagado_por', 'public.usuario'::regclass);
revoke insert, update, delete, truncate on public.vale from authenticated, anon;

-- vale do caixa da van
create function priv.vale_do_caixa() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.vale (empresa_id, prestador_id, data, valor, origem, movimento_caixa_id, lancado_por)
  select new.empresa_id, new.prestador_id, c.data, new.valor, 'caixa', new.id, new.usuario_id
  from public.caixa_van c where c.id = new.caixa_van_id
  on conflict (movimento_caixa_id) do nothing;
  return null;
end $$;
create trigger vale_do_caixa after insert on public.movimento_caixa
for each row when (new.tipo = 'vale')
execute function priv.vale_do_caixa();
revoke execute on function priv.vale_do_caixa() from public, anon, authenticated;

-- O vale segue o movimento: o movimento de vale e o caixa com movimentos não mudam valor, pessoa, tipo,
-- dia nem van, e o movimento de vale não se apaga (correção pela tela de vales: apagar e lançar de novo).
create function priv.movimento_vale_fixo() returns trigger
language plpgsql set search_path = '' as $$
begin
  if tg_op = 'DELETE' then
    if old.tipo = 'vale' then
      raise exception 'Vale do caixa não se apaga aqui: apague o vale na semana de pagamento, com motivo' using errcode = '22023';
    end if;
    return old;
  end if;
  if (old.tipo = 'vale' or new.tipo = 'vale')
     and (new.tipo, new.valor, new.prestador_id, new.caixa_van_id) is distinct from (old.tipo, old.valor, old.prestador_id, old.caixa_van_id) then
    raise exception 'Vale do caixa não muda aqui: apague o vale na semana de pagamento e lance o certo' using errcode = '22023';
  end if;
  return new;
end $$;
create trigger movimento_vale_fixo before update or delete on public.movimento_caixa
for each row execute function priv.movimento_vale_fixo();

create function priv.caixa_dia_fixo() returns trigger
language plpgsql set search_path = '' as $$
begin
  if (new.data, new.van_id) is distinct from (old.data, old.van_id)
     and exists (select 1 from public.movimento_caixa m where m.caixa_van_id = old.id) then
    raise exception 'O caixa já tem movimentos: o dia e a van não mudam' using errcode = '22023';
  end if;
  return new;
end $$;
create trigger caixa_dia_fixo before update on public.caixa_van
for each row execute function priv.caixa_dia_fixo();
revoke execute on function priv.movimento_vale_fixo(), priv.caixa_dia_fixo() from public, anon, authenticated;

insert into public.vale (empresa_id, prestador_id, data, valor, origem, movimento_caixa_id, lancado_por)
select m.empresa_id, m.prestador_id, c.data, m.valor, 'caixa', m.id, m.usuario_id
from public.movimento_caixa m join public.caixa_van c on c.id = m.caixa_van_id
where m.tipo = 'vale'
on conflict (movimento_caixa_id) do nothing;

create function public.lancar_vale(p_prestador uuid, p_data date, p_valor numeric, p_obs text default null) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_empresa uuid := priv.empresa_id();
  v_id      uuid;
begin
  if not priv.is_admin() then
    raise exception 'Sem permissão' using errcode = '42501';
  end if;
  if p_valor is null or p_valor <= 0 or round(p_valor, 2) <> p_valor or p_valor > 100000 then
    raise exception 'Valor inválido' using errcode = '22023';
  end if;
  if p_data is null or p_data > priv.hoje() then
    raise exception 'A data do vale não pode ser no futuro' using errcode = '22023';
  end if;
  if p_data < priv.hoje() - 60 then
    raise exception 'Data do vale antiga demais (mais de 60 dias): confira o ano' using errcode = '22023';
  end if;
  if length(btrim(p_obs)) > 300 then
    raise exception 'Observação longa demais (até 300 letras)' using errcode = '22023';
  end if;
  if not exists (select 1 from public.prestador where id = p_prestador and empresa_id = v_empresa) then
    raise exception 'Pessoa não encontrada' using errcode = 'P0002';
  end if;
  insert into public.vale (empresa_id, prestador_id, data, valor, origem, obs, lancado_por)
  values (v_empresa, p_prestador, p_data, p_valor, 'carlos', nullif(btrim(p_obs), ''), auth.uid())
  returning id into v_id;
  return v_id;
end $$;

create function public.apagar_vale(p_vale uuid, p_motivo text) returns void
language plpgsql security definer set search_path = '' as $$
declare v_motivo text := nullif(btrim(coalesce(p_motivo, '')), '');
begin
  if not priv.is_admin() then
    raise exception 'Sem permissão' using errcode = '42501';
  end if;
  if v_motivo is null then
    raise exception 'Diga o motivo' using errcode = '22023';
  end if;
  if length(v_motivo) > 300 then
    raise exception 'Motivo longo demais (até 300 letras)' using errcode = '22023';
  end if;
  update public.vale set apagado_em = now(), apagado_por = auth.uid(), motivo_apagado = v_motivo
  where id = p_vale and empresa_id = priv.empresa_id() and apagado_em is null;
  if not found then
    raise exception 'Vale não encontrado ou já apagado' using errcode = 'P0002';
  end if;
end $$;

revoke execute on function public.lancar_vale(uuid, date, numeric, text), public.apagar_vale(uuid, text) from public, anon;
grant execute on function public.lancar_vale(uuid, date, numeric, text), public.apagar_vale(uuid, text) to authenticated;

-- resumo_semana: vales da tabela vale
create or replace function priv.dias_semana(p_empresa uuid, p_semana date)
returns table (prestador_id uuid, data date, diaria numeric, sem_valor boolean, tem_diaria boolean, van_avisou boolean,
               minutos int, valor_horas numeric, ponto_pendente boolean, comissoes numeric, vales numeric)
language sql stable set search_path = '' as $$
  with per as (select priv.semana_de(p_semana) - 1 as ini, priv.semana_de(p_semana) + 5 as fim),
  d as (
    select e.prestador_id, e.data, vp.valor as diaria,
           exists (select 1 from public.aviso av where av.empresa_id = p_empresa and av.tipo = 'escala_diferente'
                   and av.van_id = e.van_id and av.data = e.data and av.resolvido_em is null) as van_avisou
    from public.escala e, per, lateral priv.valor_prestador(e.prestador_id, e.data) vp
    where e.empresa_id = p_empresa and vp.forma = 'diaria' and e.data between per.ini and per.fim
      and e.data <= priv.hoje()
  ),
  h as (
    -- ponto de quem recebe por hora no dia
    select pt.prestador_id, pt.data, x.minutos,
           x.pendente and pt.corrigido_em is null and pt.data < priv.hoje() as pendente,
           vp.valor as valor_hora
    from public.ponto pt, per,
         lateral public.horas_do_ponto(pt.entrada, pt.saida_almoco, pt.volta_almoco, pt.saida) x,
         lateral priv.valor_prestador(pt.prestador_id, pt.data) vp
    where pt.empresa_id = p_empresa and vp.forma = 'hora' and pt.data between per.ini and per.fim
    union all
    -- na escala, dia passado, sem ponto nenhum: pendente
    select e.prestador_id, e.data, null::int, true, vp.valor
    from public.escala e, per, lateral priv.valor_prestador(e.prestador_id, e.data) vp
    where e.empresa_id = p_empresa and vp.forma = 'hora' and e.data between per.ini and per.fim and e.data < priv.hoje()
      and not exists (select 1 from public.ponto pt where pt.prestador_id = e.prestador_id and pt.data = e.data)
  ),
  c as (
    select cm.prestador_id, a.data, sum(cm.valor) as valor
    from public.comissao cm join public.atendimento a on a.id = cm.atendimento_id, per
    where cm.empresa_id = p_empresa and not cm.pendente and a.situacao = 'finalizado' and a.data between per.ini and per.fim
    group by cm.prestador_id, a.data
  ),
  v as (
    select vl.prestador_id, vl.data, sum(vl.valor) as valor
    from public.vale vl, per
    where vl.empresa_id = p_empresa and vl.apagado_em is null and vl.data between per.ini and per.fim
    group by vl.prestador_id, vl.data
  ),
  chaves as (
    select prestador_id, data from d union select prestador_id, data from h
    union select prestador_id, data from c union select prestador_id, data from v
  )
  select k.prestador_id, k.data,
         case when d.prestador_id is not null then coalesce(d.diaria, 0) else 0 end,
         d.prestador_id is not null and d.diaria is null or h.prestador_id is not null and h.valor_hora is null,
         d.prestador_id is not null,
         coalesce(d.van_avisou, false),
         coalesce(h.minutos, 0),
         case when h.pendente or h.minutos is null then 0 else round(h.minutos * coalesce(h.valor_hora, 0) / 60.0, 2) end,
         coalesce(h.pendente, false),
         coalesce(c.valor, 0),
         coalesce(v.valor, 0)
  from chaves k
  left join d on d.prestador_id = k.prestador_id and d.data = k.data
  left join h on h.prestador_id = k.prestador_id and h.data = k.data
  left join c on c.prestador_id = k.prestador_id and c.data = k.data
  left join v on v.prestador_id = k.prestador_id and v.data = k.data
$$;

