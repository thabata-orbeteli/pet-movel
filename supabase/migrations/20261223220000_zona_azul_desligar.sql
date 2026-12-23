-- Tata 23/12: atendimento com zona azul pedida, ao ser finalizado, avisa o Carlos para desativar a zona azul.
-- O aviso (tipo 'zona_azul_desligar') aparece na faixa, no Painel e no sino; "Desligado" (ou marcar como visto no sino) fecha.
-- Se a finalização for desfeita, sai sozinho. Só no dia: zona azul de ontem já venceu.

create function priv.finalizou_desligar_zona() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_pedido public.aviso;
begin
  if new.situacao <> 'finalizado' then
    update public.aviso set resolvido_em = now()
    where atendimento_id = new.id and tipo = 'zona_azul_desligar' and resolvido_em is null;
    return null;
  end if;
  if new.data <> priv.hoje() then return null; end if;

  select * into v_pedido from public.aviso
  where empresa_id = new.empresa_id and atendimento_id = new.id and tipo = 'zona_azul'
  order by created_at desc limit 1;
  if v_pedido.id is null or exists (select 1 from public.aviso where atendimento_id = new.id
                                    and tipo = 'zona_azul_desligar' and resolvido_em is null) then
    return null;
  end if;

  -- pedido de ligar que ninguém respondeu: não faz mais sentido, o de desligar entra no lugar
  update public.aviso set resolvido_em = now()
  where atendimento_id = new.id and tipo = 'zona_azul' and resolvido_em is null;

  -- "Van 1 pede zona azul · Ana · Rua Sete, 7 · 10:32" → "Van 1 finalizou: desative a zona azul · Ana · Rua Sete, 7"
  insert into public.aviso (empresa_id, tipo, atendimento_id, van_id, data, texto)
  values (new.empresa_id, 'zona_azul_desligar', new.id, new.van_id, new.data,
          regexp_replace(replace(v_pedido.texto, ' pede zona azul', ' finalizou: desative a zona azul'), ' · \d\d:\d\d$', ''));
  return null;
end $$;
revoke execute on function priv.finalizou_desligar_zona() from public, anon, authenticated;
create trigger trg_finalizou_desligar_zona after update of situacao on public.atendimento
  for each row when (old.situacao is distinct from new.situacao and 'finalizado' in (old.situacao, new.situacao))
  execute function priv.finalizou_desligar_zona();

-- "Desligado" só fecha o aviso: não vira resposta no card da van
create or replace function public.responder_suporte(p_atendimento uuid, p_texto text, p_tipo text default null)
returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_texto text := left(nullif(btrim(coalesce(p_texto, '')), ''), 300);
begin
  if not priv.is_admin() then
    raise exception 'Sem permissão' using errcode = '42501';
  end if;
  if v_texto is null then
    raise exception 'Escolha ou escreva a resposta' using errcode = '22023';
  end if;
  if p_tipo is not null and p_tipo not in ('chamar_cliente', 'zona_azul', 'zona_azul_desligar') then
    raise exception 'Tipo de aviso inválido' using errcode = '22023';
  end if;
  if p_tipo = 'zona_azul_desligar' then
    update public.aviso set resolvido_em = now(), resolvido_por = auth.uid()
    where atendimento_id = p_atendimento and empresa_id = priv.empresa_id()
      and tipo = 'zona_azul_desligar' and resolvido_em is null;
    return;
  end if;
  update public.atendimento set
    resposta_suporte = v_texto, resposta_suporte_em = now(),
    alerta_respondido_em = case when p_tipo is distinct from 'zona_azul' and alerta_em is not null then now() else alerta_respondido_em end
  where id = p_atendimento and empresa_id = priv.empresa_id();
  if not found then
    raise exception 'Atendimento não encontrado' using errcode = '22023';
  end if;
  if p_tipo is distinct from 'chamar_cliente' then
    update public.aviso set resolvido_em = now(), resolvido_por = auth.uid()
    where atendimento_id = p_atendimento and tipo = 'zona_azul' and resolvido_em is null
      and exists (select 1 from public.usuario where id = auth.uid());
  end if;
end $$;
