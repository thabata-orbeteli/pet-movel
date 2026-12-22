-- U93 (Tata 22/12, respostas no thread "Decidir raças e portes dos pets"): porte padrão das raças em dúvida,
-- 4 raças novas e as raças GG (adulto acima de 40 kg). Só o porte padrão da raça muda: pets já cadastrados
-- não mudam em lote (o Carlos corrige no agendamento). Preço GG fica vazio na tabela: o Carlos preenche em Preços
-- (atendimento GG sem preço cai no aviso "sem preço" que já existe). A marca "G" da finalização continua igual.

with p(especie, nome, porte) as (values
  ('Cão', 'Chow Chow', 'G'),
  ('Cão', 'Pastor Australiano', 'G'),
  ('Cão', 'Samoieda (Samoyed)', 'G'),
  ('Gato', 'Maine Coon', 'G'),
  ('Gato', 'Norueguês da Floresta', 'G'),
  ('Gato', 'Ragdoll', 'G'),
  ('Gato', 'Savannah', 'G'),
  ('Cão', 'São Bernardo', 'GG'),
  ('Cão', 'Dogue Alemão (Dog Alemão)', 'GG'),
  ('Cão', 'Mastim Inglês (Mastiff)', 'GG'),
  ('Cão', 'Mastim Napolitano', 'GG'),
  ('Cão', 'Terra Nova', 'GG'),
  ('Cão', 'Leonberger', 'GG'),
  ('Cão', 'Fila Brasileiro', 'GG'),
  ('Cão', 'Bullmastiff', 'GG'),
  ('Cão', 'Dogue de Bordeaux', 'GG'),
  ('Cão', 'Cane Corso', 'GG'),
  ('Cão', 'Boiadeiro Bernês (Bernese)', 'GG'),
  ('Cão', 'Akita Americano', 'GG')
)
update public.raca r set porte_padrao = p.porte::public.porte
from p join public.especie e on e.nome = p.especie
where r.especie_id = e.id and r.empresa_id = e.empresa_id and r.nome = p.nome;

-- raças que faltavam (em todas as empresas que têm a espécie Cão)
insert into public.raca (empresa_id, especie_id, nome, porte_padrao, pelagem_padrao)
select e.empresa_id, e.id, n.nome, n.porte::public.porte, n.pelagem
from public.especie e
cross join (values
  ('Old English Sheepdog (Bobtail)', 'G', 'Dupla'),
  ('Basenji', 'P', 'Curta'),
  ('Chin Japonês (Spaniel Japonês)', 'P', 'Longa'),
  ('Setter Irlandês', 'G', 'Longa')
) n(nome, porte, pelagem)
where e.nome = 'Cão'
on conflict (empresa_id, especie_id, nome) do nothing;

-- Relatórios › Mês: "Por porte" passa a contar o GG
create or replace function public.relatorio_procedimentos(p_mes date) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_empresa uuid := priv.empresa_id();
  v_ini     date := date_trunc('month', p_mes)::date;
  v_fim     date := (date_trunc('month', p_mes) + interval '1 month')::date;
begin
  if not priv.is_admin() then
    raise exception 'Sem permissão' using errcode = '42501';
  end if;
  if p_mes is null then
    raise exception 'Diga o mês' using errcode = '22023';
  end if;
  return coalesce((
    with feitos as (
      select distinct i.atendimento_id, i.pet_id, i.servico_id, a.van_id, pe.porte
      from public.atendimento a
      join public.atendimento_item i on i.atendimento_id = a.id and i.feito is distinct from false
      join public.pet pe on pe.id = i.pet_id
      where a.empresa_id = v_empresa and a.situacao = 'finalizado' and a.data >= v_ini and a.data < v_fim
    ),
    por_van as (
      select f.servico_id, jsonb_agg(jsonb_build_object('van_id', f.van_id, 'van', vn.nome, 'quantidade', f.n)
                                     order by f.n desc, vn.nome) as lista
      from (select servico_id, van_id, count(*)::int as n from feitos group by servico_id, van_id) f
      join public.van vn on vn.id = f.van_id
      group by f.servico_id
    ),
    s as (
      select f.servico_id, count(*)::int as n,
             count(*) filter (where f.porte = 'P')::int as p,
             count(*) filter (where f.porte = 'M')::int as m,
             count(*) filter (where f.porte = 'G')::int as g,
             count(*) filter (where f.porte = 'GG')::int as gg
      from feitos f group by f.servico_id
    )
    select jsonb_agg(jsonb_build_object(
             'servico_id', s.servico_id, 'servico', sv.nome, 'quantidade', s.n,
             'por_porte', jsonb_build_object('P', s.p, 'M', s.m, 'G', s.g, 'GG', s.gg),
             'por_van', pv.lista) order by s.n desc, sv.nome)
    from s join public.servico sv on sv.id = s.servico_id join por_van pv on pv.servico_id = s.servico_id
  ), '[]'::jsonb);
end $$;

