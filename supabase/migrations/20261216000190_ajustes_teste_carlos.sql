-- 0190 · Ajustes do teste do Carlos (Thábata 16/12)
-- 1. WhatsApp de fora do Brasil (clientes que moram fora e pagam pets daqui): "+" + código do país + número.
-- 2. "Banho" passa a se chamar "Banho com tosa higiênica" (o banho já inclui a tosa higiênica). O nome é do
--    cadastro do serviço, então vale também para o que já foi lançado (relatórios, faturas).
-- 3. Nome do cliente, do pet e do contato, rua e bairro: primeira letra maiúscula, as outras minúsculas
--    ("de", "da", "do", "das", "dos", "e" ficam minúsculas no meio), ao gravar.

-- 1 ---------------------------------------------------------------------------------------------------------
alter table public.contato drop constraint contato_whatsapp_check;
alter table public.contato add constraint contato_whatsapp_check
  check (whatsapp ~ '^\+55[1-9][0-9]{9,10}$' or (whatsapp ~ '^\+[1-9][0-9]{7,14}$' and whatsapp !~ '^\+55'));
alter table public.prestador drop constraint prestador_whatsapp_check;
alter table public.prestador add constraint prestador_whatsapp_check
  check (whatsapp ~ '^\+55[1-9][0-9]{9,10}$' or (whatsapp ~ '^\+[1-9][0-9]{7,14}$' and whatsapp !~ '^\+55'));

-- 2 ---------------------------------------------------------------------------------------------------------
update public.servico s set nome = 'Banho com tosa higiênica'
where s.nome = 'Banho'
  and not exists (select 1 from public.servico o where o.empresa_id = s.empresa_id and o.nome = 'Banho com tosa higiênica');

-- 3 ---------------------------------------------------------------------------------------------------------
create function priv.nome_bonito(p text) returns text
language plpgsql immutable set search_path = '' as $$
declare
  v_palavras text[];
  v_saida    text[] := '{}';
  v_p        text;
  i          int := 0;
begin
  if p is null or btrim(p) = '' then
    return p;
  end if;
  v_palavras := regexp_split_to_array(btrim(regexp_replace(p, '\s+', ' ', 'g')), ' ');
  foreach v_p in array v_palavras loop
    i := i + 1;
    if i > 1 and lower(v_p) in ('de', 'da', 'do', 'das', 'dos', 'e', 'di', 'du') then
      v_saida := v_saida || lower(v_p);
    elsif v_p ~ '[0-9]' then
      v_saida := v_saida || upper(v_p);           -- "4b", "c228": unidade fica como código ("4B")
    else
      -- sem depender do locale do banco (upper/lower nem sempre mexem nos acentos): "jOÃO" → "João"
      v_p := translate(lower(v_p), 'ÁÀÂÃÄÉÈÊËÍÌÎÏÓÒÔÕÖÚÙÛÜÇÑ', 'áàâãäéèêëíìîïóòôõöúùûüçñ');
      v_saida := v_saida || (translate(upper(left(v_p, 1)), 'áàâãäéèêëíìîïóòôõöúùûüçñ', 'ÁÀÂÃÄÉÈÊËÍÌÎÏÓÒÔÕÖÚÙÛÜÇÑ')
                             || substr(v_p, 2));
    end if;
  end loop;
  return array_to_string(v_saida, ' ');
end $$;

create function priv.bonito_cliente() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  new.nome := priv.nome_bonito(new.nome);
  new.rua := priv.nome_bonito(new.rua);
  new.bairro := priv.nome_bonito(new.bairro);
  return new;
end $$;
create trigger trg_bonito before insert or update of nome, rua, bairro on public.cliente
  for each row execute function priv.bonito_cliente();
create trigger trg_bonito before insert or update of nome, rua, bairro on public.endereco_cliente
  for each row execute function priv.bonito_cliente();

create function priv.bonito_nome() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  new.nome := priv.nome_bonito(new.nome);
  return new;
end $$;
create trigger trg_bonito before insert or update of nome on public.pet
  for each row execute function priv.bonito_nome();
create trigger trg_bonito before insert or update of nome on public.contato
  for each row execute function priv.bonito_nome();

revoke execute on function priv.nome_bonito(text), priv.bonito_cliente(), priv.bonito_nome() from public;

-- 4 ---------------------------------------------------------------------------------------------------------
-- Escala de trabalho da empresa (dias da semana em que o pet móvel trabalha; 1 = segunda … 7 = domingo).
-- Dia fora dela não gera ponto pendente para quem recebe por hora (ex.: domingo do José Bispo).
alter table public.empresa add column dias_trabalho smallint[] not null default '{1,2,3,4,5,6}'
  check (dias_trabalho <@ '{1,2,3,4,5,6,7}'::smallint[]);
comment on column public.empresa.dias_trabalho is 'Dias da semana em que a empresa trabalha (ISO: 1 = segunda, 7 = domingo).';

create or replace function public.pontos_pendentes(p_de date, p_ate date)
returns table (prestador_id uuid, nome text, data date, ponto_id uuid, entrada timestamptz, saida_almoco timestamptz,
               volta_almoco timestamptz, saida timestamptz, motivo text)
language plpgsql stable security invoker set search_path = '' as $$
declare
  v_dias smallint[] := (select e.dias_trabalho from public.empresa e where e.id = priv.empresa_id());
begin
  if not priv.is_admin() then
    raise exception 'Sem permissão' using errcode = '42501';
  end if;
  return query
  select p.prestador_id, pr.nome, p.data, p.id, p.entrada, p.saida_almoco, p.volta_almoco, p.saida,
         case when p.entrada is null then 'sem entrada' else 'sem saída' end
  from public.ponto p join public.prestador pr on pr.id = p.prestador_id
  where p.empresa_id = priv.empresa_id() and p.data between p_de and least(p_ate, priv.hoje() - 1)
    and (p.entrada is null or p.saida is null)
    and p.corrigido_em is null            -- o Carlos já olhou (inclusive falta: dia corrigido sem horas)
    and extract(isodow from p.data)::smallint = any (v_dias)
  union all
  select distinct e.prestador_id, pr.nome, e.data, null::uuid, null::timestamptz, null::timestamptz, null::timestamptz,
         null::timestamptz, 'na escala, sem ponto'
  from public.escala e join public.prestador pr on pr.id = e.prestador_id and pr.forma_pagamento = 'hora'
  where e.empresa_id = priv.empresa_id() and e.data between p_de and least(p_ate, priv.hoje() - 1)
    and extract(isodow from e.data)::smallint = any (v_dias)
    and not exists (select 1 from public.ponto p where p.prestador_id = e.prestador_id and p.data = e.data)
  order by 3, 2;
end $$;

-- dias da semana de pagamento (0188) sem pendência de ponto em dia fora da escala de trabalho
create or replace function priv.dias_semana(p_empresa uuid, p_semana date)
returns table (prestador_id uuid, data date, diaria numeric, sem_valor boolean, tem_diaria boolean, van_avisou boolean,
               minutos int, valor_horas numeric, ponto_pendente boolean, comissoes numeric, vales numeric,
               comissoes_g numeric, qtd_g int)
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
           x.pendente and pt.corrigido_em is null and pt.data < priv.hoje()
             and extract(isodow from pt.data)::smallint = any (coalesce((select em.dias_trabalho from public.empresa em where em.id = p_empresa), '{1,2,3,4,5,6}'::smallint[])) as pendente,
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
      and extract(isodow from e.data)::smallint = any (coalesce((select em.dias_trabalho from public.empresa em where em.id = p_empresa), '{1,2,3,4,5,6}'::smallint[]))
  ),
  -- D-119: valor das horas pela semana (minutos da semana × valor da hora, um arredondamento por valor da hora);
  -- o valor de cada dia é a diferença dos acumulados, para a soma dos dias dar o valor da semana
  hv as (
    select h.*, round(sum(m) over w * coalesce(h.valor_hora, 0) / 60.0, 2)
                - round((sum(m) over w - m) * coalesce(h.valor_hora, 0) / 60.0, 2) as valor
    from (select h.*, case when h.pendente or h.minutos is null then 0 else h.minutos end as m from h) h
    window w as (partition by h.prestador_id, h.valor_hora order by h.data rows between unbounded preceding and current row)
  ),
  c as (  -- comissões semanais: pela data do atendimento
    select cm.prestador_id, a.data, sum(cm.valor) as valor
    from public.comissao cm join public.atendimento a on a.id = cm.atendimento_id
    join public.tipo_comissao t on t.id = cm.tipo_comissao_id, per
    where cm.empresa_id = p_empresa and not cm.pendente and a.situacao = 'finalizado' and a.data between per.ini and per.fim
      and not t.marcada_pela_equipe
    group by cm.prestador_id, a.data
  ),
  g as (  -- G: no último sábado do mês do G (atendimentos até ~6 semanas antes)
    select cm.prestador_id, priv.pagamento_g(a.data) as data, sum(cm.valor) as valor,
           count(*) filter (where cm.valor > 0)::int as qtd
    from public.comissao cm join public.atendimento a on a.id = cm.atendimento_id
    join public.tipo_comissao t on t.id = cm.tipo_comissao_id, per
    where cm.empresa_id = p_empresa and not cm.pendente and a.situacao = 'finalizado' and t.marcada_pela_equipe
      and a.data between per.fim - 42 and per.fim and priv.pagamento_g(a.data) between per.ini and per.fim
    group by cm.prestador_id, priv.pagamento_g(a.data)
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
    union select prestador_id, data from g
  )
  select k.prestador_id, k.data,
         case when d.prestador_id is not null then coalesce(d.diaria, 0) else 0 end,
         d.prestador_id is not null and d.diaria is null or h.prestador_id is not null and h.valor_hora is null,
         d.prestador_id is not null,
         coalesce(d.van_avisou, false),
         coalesce(h.minutos, 0),
         coalesce(h.valor, 0),
         coalesce(h.pendente, false),
         coalesce(c.valor, 0),
         coalesce(v.valor, 0),
         coalesce(g.valor, 0),
         coalesce(g.qtd, 0)
  from chaves k
  left join d on d.prestador_id = k.prestador_id and d.data = k.data
  left join hv h on h.prestador_id = k.prestador_id and h.data = k.data
  left join c on c.prestador_id = k.prestador_id and c.data = k.data
  left join v on v.prestador_id = k.prestador_id and v.data = k.data
  left join g on g.prestador_id = k.prestador_id and g.data = k.data
  where not exists (select 1 from public.prestador p where p.id = k.prestador_id and p.sem_custo)
$$;

-- 5 ---------------------------------------------------------------------------------------------------------
-- Valores que o Carlos já ajustou desde os dados reais (01/12) viram o preço do pet para as próximas vezes
-- (o mais recente de cada pet e serviço), como os novos já fazem. Pet que já tem preço próprio fica como está.
insert into public.preco_cliente (empresa_id, cliente_id, pet_id, servico_id, valor)
select distinct on (i.pet_id, i.servico_id) a.empresa_id, a.cliente_id, i.pet_id, i.servico_id, v.valor
from public.atendimento_item_valor v
join public.atendimento_item i on i.id = v.atendimento_item_id
join public.atendimento a on a.id = i.atendimento_id
join public.empresa e on e.id = a.empresa_id
join public.pet p on p.id = i.pet_id and p.cliente_id = a.cliente_id
where v.ajustado and v.valor is not null and e.dados_reais_desde is not null and a.data >= e.dados_reais_desde
  and a.situacao = 'finalizado'
  and not exists (select 1 from public.preco_cliente pc
                  where pc.cliente_id = a.cliente_id and pc.pet_id = i.pet_id and pc.servico_id = i.servico_id)
order by i.pet_id, i.servico_id, a.data desc, v.updated_at desc;
