-- U111 · Pedidos e Rotina da van com menos toques (Thábata 22/12, prévia aprovada).
-- (1) Itens prontos de Reposição: o Carlos cadastra a lista; a van lê só os ativos e pede com um toque (texto = nome do item).
-- (2) A van não diz nem vê quem pediu/fez: o banco grava pela escala do dia daquela van (Reposição = banhista; Reparos e
--     Rotina = motorista). Sem escala, ou dois da mesma função: grava sem pessoa. Só o Carlos vê o nome.

create table public.pedido_reposicao_item (
  id         uuid primary key default gen_random_uuid(),
  empresa_id uuid not null default priv.empresa_id() references public.empresa(id),
  nome       text not null check (length(btrim(nome)) between 1 and 80),
  ativo      boolean not null default true,
  ordem      int not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index pedido_reposicao_item_nome_idx on public.pedido_reposicao_item (empresa_id, lower(btrim(nome)));
comment on table public.pedido_reposicao_item is 'Itens prontos da aba Pedidos › Reposição da van (U111). Van lê só os ativos.';
select priv.preparar_tabela('public.pedido_reposicao_item'::regclass);
select priv.politica_admin('public.pedido_reposicao_item'::regclass);
create policy van_le on public.pedido_reposicao_item for select to authenticated
  using (ativo and priv.van_id() is not null and empresa_id = (select priv.empresa_id()));

insert into public.pedido_reposicao_item (empresa_id, nome, ordem)
select e.id, i.nome, i.ordem from public.empresa e, (values ('Repor shampoo', 1), ('Repor hidratante', 2), ('Adesivo', 3)) i(nome, ordem)
on conflict do nothing;

insert into priv.modo_teste_tipo (tabela, rotulo, ordem, lancamento, no_menu, descricao) values
('pedido_reposicao_item', 'Item de reposição', 22, false, true, $d$t.nome$d$);

alter table public.pedido_equipe alter column quem_pediu drop not null;
alter table public.rotina_registro alter column quem drop not null;

-- Quem da função estava na escala da van no dia; nenhum ou mais de um = null (nunca pergunta).
create function priv.quem_da_escala(p_van uuid, p_data date, p_funcao text) returns uuid
language sql stable security definer set search_path = '' as $$
  select case when count(*) = 1 then min(e.prestador_id::text)::uuid end
  from public.escala e
  where e.empresa_id = priv.empresa_id() and e.van_id = p_van and e.data = p_data and e.funcao::text = p_funcao
$$;
revoke execute on function priv.quem_da_escala(uuid, date, text) from public, anon, authenticated;

create or replace function public.registrar_pedido_equipe(p_id uuid, p_aba text, p_texto text, p_quem uuid, p_hora_celular timestamptz)
returns text
language plpgsql security definer set search_path = '' as $$
declare
  v_empresa uuid := priv.empresa_id();
  v_van     uuid := priv.van_id();
  v_ped     public.pedido_equipe;
  v_texto   text;
  v_quem    uuid := p_quem;
begin
  if v_van is null then
    raise exception 'Sem permissão' using errcode = '42501';
  end if;
  if p_id is null or p_hora_celular is null then
    raise exception 'Ação incompleta' using errcode = '22023';
  end if;
  select * into v_ped from public.pedido_equipe where id = p_id;
  if v_ped.id is not null then
    if v_ped.empresa_id = v_empresa and v_ped.van_id = v_van then
      return 'repetido';
    end if;
    raise exception 'Pedido não encontrado' using errcode = '22023';
  end if;
  if p_aba is null or p_aba not in ('reposicao', 'reparo') then
    raise exception 'Escolha Reposição ou Reparos' using errcode = '22023';
  end if;
  v_texto := priv.texto_pedido(p_texto);
  -- U111: a van não diz mais quem pediu; vem da escala do dia (Reposição = banhista, Reparos = motorista).
  -- Pedido antigo ainda na fila do celular pode trazer a pessoa: continua valendo.
  if p_quem is not null then
    perform priv.conferir_quem_pede(p_quem);
  else
    v_quem := priv.quem_da_escala(v_van, (least(p_hora_celular, now()) at time zone 'America/Sao_Paulo')::date,
                                  case p_aba when 'reposicao' then 'banhista' else 'motorista' end);
  end if;

  insert into public.pedido_equipe (id, empresa_id, van_id, aba, texto, quem_pediu, hora_celular)
  values (p_id, v_empresa, v_van, p_aba, v_texto, v_quem, p_hora_celular)
  on conflict (id) do nothing;
  if not found then
    return 'repetido';
  end if;
  insert into public.aviso (id, empresa_id, tipo, van_id, data, texto)
  select p_id, v_empresa, 'pedido_equipe', v_van, (least(p_hora_celular, now()) at time zone 'America/Sao_Paulo')::date,
         format('%s · %s: %s%s', v.nome, case p_aba when 'reposicao' then 'Reposição' else 'Reparos' end, v_texto,
                coalesce(' (' || p.nome || ')', ''))
    from public.van v left join public.prestador p on p.id = v_quem
   where v.id = v_van
  on conflict (id) do nothing;
  return 'aplicado';
end $$;


create or replace function public.registrar_rotina(p_id uuid, p_tarefa uuid, p_data date, p_feito boolean, p_quem uuid,
                                        p_comentario text, p_hora_celular timestamptz)
returns text
language plpgsql security definer set search_path = '' as $$
declare
  v_empresa uuid := priv.empresa_id();
  v_van     uuid := priv.van_id();
  v_reg     public.rotina_registro;
  v_t       public.rotina_tarefa;
  v_coment  text := nullif(btrim(coalesce(p_comentario, '')), '');
  v_dia     date;
  v_quem    uuid := p_quem;
begin
  if v_van is null then
    raise exception 'Sem permissão' using errcode = '42501';
  end if;
  if p_id is null or p_hora_celular is null or p_data is null or p_feito is null then
    raise exception 'Ação incompleta' using errcode = '22023';
  end if;
  select * into v_reg from public.rotina_registro where id = p_id;
  if v_reg.id is not null then
    if v_reg.empresa_id = v_empresa and v_reg.van_id = v_van then
      return 'repetido';
    end if;
    raise exception 'Tarefa não encontrada' using errcode = '22023';
  end if;
  select * into v_t from public.rotina_tarefa
   where id = p_tarefa and empresa_id = v_empresa and (van_id is null or van_id = v_van);
  if v_t.id is null then
    raise exception 'Tarefa não encontrada' using errcode = '22023';
  end if;
  v_dia := (least(p_hora_celular, now()) at time zone 'America/Sao_Paulo')::date;
  if p_data > v_dia or not priv.rotina_ocorre(v_t, p_data) then
    raise exception 'Esta tarefa não é deste dia' using errcode = '22023';
  end if;
  -- U111: quem fez vem da escala do dia (motorista); resposta antiga ainda na fila pode trazer a pessoa
  if p_quem is not null then
    if not exists (select 1 from public.prestador where id = p_quem and empresa_id = v_empresa and ativo) then
      raise exception 'Escolha quem da equipe' using errcode = '22023';
    end if;
  else
    v_quem := priv.quem_da_escala(v_van, p_data, 'motorista');
  end if;
  if length(coalesce(v_coment, '')) > 300 then
    raise exception 'Comentário com mais de 300 letras' using errcode = '22023';
  end if;

  insert into public.rotina_registro (id, empresa_id, tarefa_id, van_id, data, feito, quem, comentario, hora_celular)
  values (p_id, v_empresa, v_t.id, v_van, p_data, p_feito, v_quem, v_coment, p_hora_celular)
  on conflict do nothing;
  if not found then
    return 'repetido';   -- a ocorrência já tinha um "Fiz"
  end if;

  -- a resposta chegou (mesmo atrasada, pela fila): o aviso "sem resposta" aberto dessa ocorrência sai do sino
  delete from public.aviso
   where id = priv.rotina_aviso_id(v_t.id, v_van, p_data) and tipo = 'rotina_sem_resposta' and resolvido_em is null;

  if not p_feito then
    insert into public.aviso (id, empresa_id, tipo, van_id, data, texto)
    select p_id, v_empresa, 'rotina_nao_fiz', v_van, p_data,
           format('%s · Rotina não feita: %s (%s)%s', v.nome, v_t.nome, concat_ws(', ', p.nome, to_char(p_data, 'DD/MM')),
                  coalesce(': ' || v_coment, ''))
      from public.van v left join public.prestador p on p.id = v_quem
     where v.id = v_van
    on conflict (id) do nothing;
  end if;
  return 'aplicado';
end $$;
