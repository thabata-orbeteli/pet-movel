-- 0046 · Semana de pagamento (T56). Só admin.
-- Semana = segunda-feira (chave) e vai do domingo anterior ao sábado: trabalho no domingo conta na semana
-- seguinte. priv.semana_de(dia) dá a segunda da semana de pagamento de um dia.
-- - semana_pagamento: uma linha por prestador e semana (extra com motivo, ajuste, pago em/por e valores
--   congelados; marcar pago e congelar vêm na T58).
-- - resumo_semana(semana): por pessoa e dia a dia:
--     a forma de pagamento (diária ou hora) também tem vigência: prestador_valor.forma_pagamento (a do
--              cadastro quando não informada); cada dia usa a forma e o valor vigentes naquele dia;
--     diárias: da tabela escala (o "Está diferente" da van não muda a escala), até hoje (dia futuro não
--              entra), pelo valor vigente; marca "van avisou diferença" enquanto o aviso escala_diferente
--              daquela van e dia estiver aberto;
--     horas:   do ponto × valor da hora vigente (almoço esquecido desconta 1 h). Dia passado sem entrada ou
--              sem saída, ou na escala sem ponto nenhum, fica fora do total e marcado pendente, até o Carlos
--              corrigir (corrigido sem horas = falta, sem pendência). Hoje sem saída: ainda trabalhando;
--     sem valor cadastrado: o dia entra com 0 e a pessoa vem marcada 'sem_valor' (não pagar assim);
--     comissões: não pendentes, de atendimentos finalizados, pela data do atendimento;
--     vales:   do caixa da van (tipo vale), pelo dia do caixa (a T57 troca pela tabela vale);
--     total = diárias + horas + comissões + extra + ajuste − vales (horas arredondadas por dia, como no
--              detalhe). Semana paga (T58): a pessoa vem como foi congelada.
-- PROVISÓRIA (D-072): ver docs/decisoes-pendentes.md.

create function priv.semana_de(p_dia date) returns date
language sql immutable set search_path = '' as $$
  select date_trunc('week', (p_dia + 1)::timestamp)::date
$$;

create table public.semana_pagamento (
  id             uuid primary key default gen_random_uuid(),
  empresa_id     uuid not null default priv.empresa_id() references public.empresa(id),
  prestador_id   uuid not null references public.prestador(id),
  semana         date not null check (extract(isodow from semana) = 1),
  extra          numeric(10,2) not null default 0 check (extra >= 0),
  motivo_extra   text check (length(motivo_extra) <= 300),
  ajuste         numeric(10,2) not null default 0,
  motivo_ajuste  text check (length(motivo_ajuste) <= 1000),
  pago_em        timestamptz,
  pago_por       uuid references public.usuario(id),
  congelado      jsonb,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now(),
  unique (empresa_id, prestador_id, semana),
  check (extra = 0 or nullif(btrim(motivo_extra), '') is not null),
  check (ajuste = 0 or nullif(btrim(motivo_ajuste), '') is not null),
  check ((pago_em is null) = (pago_por is null)),
  check ((pago_em is null) = (congelado is null))
);
select priv.preparar_tabela('public.semana_pagamento'::regclass);
select priv.politica_admin('public.semana_pagamento'::regclass);
select priv.fk_empresa('public.semana_pagamento'::regclass, 'prestador_id', 'public.prestador'::regclass);
select priv.fk_empresa('public.semana_pagamento'::regclass, 'pago_por', 'public.usuario'::regclass);
-- só pelas funções (extra, pagar: T58)
revoke insert, update, delete, truncate on public.semana_pagamento from authenticated, anon;

-- Forma de pagamento com vigência (diária → hora a partir de uma data). Nula = a do cadastro.
alter table public.prestador_valor add column forma_pagamento public.forma_pagamento;
update public.prestador_valor v set forma_pagamento = p.forma_pagamento from public.prestador p where p.id = v.prestador_id;
-- valor novo sem forma: a do cadastro no momento (os antigos guardam a deles)
create function priv.prestador_valor_forma() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.forma_pagamento is null then
    new.forma_pagamento := (select forma_pagamento from public.prestador where id = new.prestador_id);
  end if;
  return new;
end $$;
create trigger prestador_valor_forma before insert on public.prestador_valor
for each row execute function priv.prestador_valor_forma();
revoke execute on function priv.prestador_valor_forma() from public, anon, authenticated;

-- Forma e valor vigentes do prestador num dia (sem vigência: forma do cadastro e valor nulo)
create function priv.valor_prestador(p_prestador uuid, p_dia date)
returns table (forma public.forma_pagamento, valor numeric)
language sql stable set search_path = '' as $$
  select coalesce(v.forma_pagamento, p.forma_pagamento), v.valor
  from public.prestador p
  left join lateral (select x.forma_pagamento, x.valor from public.prestador_valor x
                     where x.prestador_id = p.id and x.vigencia_inicio <= p_dia
                     order by x.vigencia_inicio desc limit 1) v on true
  where p.id = p_prestador
$$;

-- Linhas dia a dia da semana (todas as pessoas com algo na semana)
create function priv.dias_semana(p_empresa uuid, p_semana date)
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
    select m.prestador_id, cx.data, sum(m.valor) as valor
    from public.movimento_caixa m join public.caixa_van cx on cx.id = m.caixa_van_id, per
    where m.empresa_id = p_empresa and m.tipo = 'vale' and cx.data between per.ini and per.fim
    group by m.prestador_id, cx.data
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

revoke execute on function priv.semana_de(date), priv.valor_prestador(uuid, date), priv.dias_semana(uuid, date)
  from public, anon, authenticated;

create function public.resumo_semana(p_semana date) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_empresa uuid := priv.empresa_id();
  v_semana  date;
begin
  if not priv.is_admin() then
    raise exception 'Sem permissão' using errcode = '42501';
  end if;
  if p_semana is null then
    raise exception 'Diga a semana' using errcode = '22023';
  end if;
  v_semana := priv.semana_de(p_semana);
  return (
    with dias as (select * from priv.dias_semana(v_empresa, v_semana)),
    pessoas as (
      select prestador_id from dias
      union select sp.prestador_id from public.semana_pagamento sp where sp.empresa_id = v_empresa and sp.semana = v_semana
    ),
    linhas as (
      select p.id, p.nome, p.funcao, p.forma_pagamento,
             coalesce(sp.extra, 0) as extra, sp.motivo_extra, coalesce(sp.ajuste, 0) as ajuste, sp.motivo_ajuste,
             sp.pago_em, sp.congelado,
             (select count(*) from dias x where x.prestador_id = p.id and x.tem_diaria)::int as diarias,
             exists (select 1 from dias x where x.prestador_id = p.id and x.sem_valor) as sem_valor,
             coalesce((select sum(x.diaria) from dias x where x.prestador_id = p.id), 0) as valor_diarias,
             coalesce((select sum(x.minutos) from dias x where x.prestador_id = p.id and not x.ponto_pendente), 0)::int as minutos,
             coalesce((select sum(x.valor_horas) from dias x where x.prestador_id = p.id), 0) as valor_horas,
             coalesce((select sum(x.comissoes) from dias x where x.prestador_id = p.id), 0) as comissoes,
             coalesce((select sum(x.vales) from dias x where x.prestador_id = p.id), 0) as vales,
             coalesce((select jsonb_agg(jsonb_build_object(
                 'data', x.data, 'diaria', x.diaria, 'minutos', x.minutos, 'valor_horas', x.valor_horas,
                 'ponto_pendente', x.ponto_pendente, 'comissoes', x.comissoes, 'vales', x.vales,
                 'sem_valor', x.sem_valor, 'van_avisou_diferenca', x.van_avisou) order by x.data)
               from dias x where x.prestador_id = p.id), '[]'::jsonb) as dias,
             exists (select 1 from dias x where x.prestador_id = p.id and x.ponto_pendente) as tem_pendente,
             exists (select 1 from dias x where x.prestador_id = p.id and x.van_avisou) as van_avisou
      from pessoas pe join public.prestador p on p.id = pe.prestador_id
      left join public.semana_pagamento sp on sp.empresa_id = v_empresa and sp.prestador_id = p.id and sp.semana = v_semana
    )
    select jsonb_build_object(
      'semana', v_semana, 'de', v_semana - 1, 'ate', v_semana + 5,
      'comissoes_pendentes', (select count(*) from public.comissao cm join public.atendimento a on a.id = cm.atendimento_id
                              where cm.empresa_id = v_empresa and cm.pendente and a.situacao = 'finalizado'
                                and a.data between v_semana - 1 and v_semana + 5),
      'pessoas', coalesce((select jsonb_agg(case when l.congelado is not null
          then l.congelado || jsonb_build_object('pago_em', l.pago_em, 'congelado', true)
          else jsonb_build_object(
          'prestador_id', l.id, 'nome', l.nome, 'funcao', l.funcao, 'forma_pagamento', l.forma_pagamento,
          'diarias', l.diarias, 'valor_diarias', l.valor_diarias, 'minutos', l.minutos, 'valor_horas', l.valor_horas,
          'comissoes', l.comissoes, 'extra', l.extra, 'motivo_extra', l.motivo_extra,
          'ajuste', l.ajuste, 'motivo_ajuste', l.motivo_ajuste, 'vales', l.vales,
          'total', l.valor_diarias + l.valor_horas + l.comissoes + l.extra + l.ajuste - l.vales,
          'pago_em', null, 'congelado', false, 'sem_valor', l.sem_valor,
          'ponto_pendente', l.tem_pendente, 'van_avisou_diferenca', l.van_avisou,
          'dias', l.dias) end order by l.nome) from linhas l), '[]'::jsonb)
    )
  );
end $$;

revoke execute on function public.resumo_semana(date) from public, anon;
grant execute on function public.resumo_semana(date) to authenticated;
