-- Almoço não marcado (ou marcado pela metade) desconta 30 minutos, não mais 1 hora (Thábata 23/12).
-- Vale a partir do domingo 20/12/2026, começo da semana de pagamento em aberto: as anteriores ficam como foram pagas
-- (mudar a conta delas criaria acertos sozinhos no pagamento seguinte). Igual em web/src/lib/ponto.ts.
create or replace function public.horas_do_ponto(p_entrada timestamptz, p_saida_almoco timestamptz,
                                                 p_volta_almoco timestamptz, p_saida timestamptz)
returns table (minutos int, almoco_minutos int, pendente boolean)
language sql immutable set search_path = '' as $$
  select
    case when p_entrada is null or p_saida is null then null
         else greatest(0, (extract(epoch from p_saida - p_entrada) / 60)::int
                          - case when p_saida_almoco is not null and p_volta_almoco is not null
                                 then (extract(epoch from p_volta_almoco - p_saida_almoco) / 60)::int
                                 when p_entrada >= '2026-12-20 00:00:00-03'::timestamptz then 30
                                 else 60 end)
    end,
    case when p_saida_almoco is not null and p_volta_almoco is not null
         then (extract(epoch from p_volta_almoco - p_saida_almoco) / 60)::int end,
    p_entrada is null or p_saida is null
$$;
