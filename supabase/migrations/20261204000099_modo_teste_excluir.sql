-- 0099 · Fase de testes: excluir cadastros e lançamentos (Thábata 04/12, U15)
-- Exceção autorizada à regra "nunca apagar dados": enquanto empresa.modo_teste estiver ligado, o administrador
-- exclui qualquer cadastro ou lançamento, e tudo que depende dele (segue as chaves estrangeiras do schema public,
-- de baixo para cima), numa transação. "Encerrar a fase de testes" desliga modo_teste para sempre.
-- A auditoria (log_alteracao) continua registrando cada linha apagada.
-- As travas que impedem apagar (mês fechado, vale do caixa) só abrem dentro dessas funções: o GUC local
-- pet.modo_teste_excluindo = 'on' E a empresa da linha em modo_teste. Fora disso nada muda.

alter table public.empresa add column modo_teste boolean not null default true;
comment on column public.empresa.modo_teste is
  'Fase de testes: o administrador pode excluir cadastros e lançamentos. Desligado, não volta a ligar.';

create function priv.modo_teste_nao_volta() returns trigger
language plpgsql set search_path = '' as $$
begin
  if not old.modo_teste and new.modo_teste then
    raise exception 'A fase de testes já foi encerrada e não volta' using errcode = '22023';
  end if;
  return new;
end $$;
revoke execute on function priv.modo_teste_nao_volta() from public, anon, authenticated;
create trigger empresa_modo_teste_nao_volta before update of modo_teste on public.empresa
  for each row execute function priv.modo_teste_nao_volta();

-- ---------------------------------------------------------------------------------------------------------
-- Lista branca: o que pode ser excluído. empresa, usuario e log_alteracao ficam fora (o teste 087 cobra que
-- toda tabela nova do schema public entre aqui ou na lista de fora).
-- descricao: expressão SQL sobre a linha "t" (texto mostrado na lista com busca).
-- lancamento: entra em "Apagar todos os lançamentos" (os cadastros ficam).
-- no_menu: aparece na lista suspensa do tipo (as partes internas só vão junto com o registro de cima).
-- ---------------------------------------------------------------------------------------------------------
create table priv.modo_teste_tipo (
  tabela     text primary key,
  rotulo     text not null,
  ordem      int not null,
  lancamento boolean not null,
  no_menu    boolean not null default true,
  descricao  text not null
);
revoke all on priv.modo_teste_tipo from public, anon, authenticated;

create function priv.mt_reais(p numeric) returns text
language sql immutable set search_path = '' as $$
  select 'R$ ' || replace(to_char(coalesce(p, 0), 'FM999999990.00'), '.', ',')
$$;
create function priv.mt_data(p date) returns text
language sql immutable set search_path = '' as $$
  select coalesce(to_char(p, 'DD/MM/YYYY'), 'sem data')
$$;
revoke execute on function priv.mt_reais(numeric), priv.mt_data(date) from public, anon, authenticated;

insert into priv.modo_teste_tipo (tabela, rotulo, ordem, lancamento, no_menu, descricao) values
-- cadastros
('cliente', 'Cliente', 1, false, true, $d$t.nome$d$),
('contato', 'Contato de cliente', 2, false, true,
  $d$t.nome || ' · ' || coalesce((select c.nome from public.cliente c where c.id = t.cliente_id), '')$d$),
('pet', 'Pet', 3, false, true,
  $d$t.nome || ' · ' || coalesce((select c.nome from public.cliente c where c.id = t.cliente_id), '')$d$),
('condominio', 'Condomínio', 4, false, true, $d$t.nome$d$),
('prestador', 'Prestador', 5, false, true, $d$t.nome || ' · ' || t.funcao::text$d$),
('prestador_valor', 'Valor do prestador', 6, false, true,
  $d$coalesce((select p.nome from public.prestador p where p.id = t.prestador_id), '') || ' · ' || priv.mt_reais(t.valor)
     || ' desde ' || priv.mt_data(t.vigencia_inicio)$d$),
('prestador_comissao', 'Comissão do prestador (cadastro)', 7, false, true,
  $d$coalesce((select p.nome from public.prestador p where p.id = t.prestador_id), '') || ' · '
     || coalesce((select k.nome from public.tipo_comissao k where k.id = t.tipo_comissao_id), '') || ' · ' || priv.mt_reais(t.valor)$d$),
('van', 'Van', 8, false, true, $d$t.nome || coalesce(' · ' || t.placa, '')$d$),
('servico', 'Serviço', 9, false, true, $d$t.nome$d$),
('tabela_preco', 'Tabela de preços', 10, false, true, $d$t.nome || ' · desde ' || priv.mt_data(t.vigencia_inicio)$d$),
('preco_servico', 'Preço da tabela', 11, false, true,
  $d$coalesce((select s.nome from public.servico s where s.id = t.servico_id), '') || ' · '
     || coalesce((select e.nome from public.especie e where e.id = t.especie_id), '') || ' ' || coalesce(t.porte::text, '')
     || ' · ' || priv.mt_reais(t.valor)$d$),
('preco_raca', 'Preço por raça', 12, false, true,
  $d$coalesce((select r.nome from public.raca r where r.id = t.raca_id), '') || ' · '
     || coalesce((select s.nome from public.servico s where s.id = t.servico_id), '') || ' · ' || priv.mt_reais(t.valor)$d$),
('preco_cliente', 'Preço do cliente', 13, false, true,
  $d$coalesce((select c.nome from public.cliente c where c.id = t.cliente_id), '')
     || coalesce(' · ' || (select p.nome from public.pet p where p.id = t.pet_id), '') || ' · '
     || coalesce((select s.nome from public.servico s where s.id = t.servico_id), '') || ' · ' || priv.mt_reais(t.valor)$d$),
('tipo_comissao', 'Tipo de comissão', 14, false, true, $d$t.nome$d$),
('categoria_gasto', 'Categoria de gasto', 15, false, true,
  $d$t.nome || case when t.codigo is not null then ' (fixa, não se exclui)' else '' end$d$),
('especie', 'Espécie', 16, false, true, $d$t.nome$d$),
('raca', 'Raça', 17, false, true,
  $d$t.nome || ' · ' || coalesce((select e.nome from public.especie e where e.id = t.especie_id), '')$d$),
('feriado', 'Feriado', 18, false, true, $d$priv.mt_data(t.data) || ' · ' || t.nome$d$),
('recorrencia', 'Agenda fixa', 19, false, true,
  $d$coalesce((select c.nome from public.cliente c where c.id = t.cliente_id), '') || ' · ' || t.frequencia::text
     || coalesce(' · ' || (select v.nome from public.van v where v.id = t.van_id), '')$d$),
('recorrencia_item', 'Item da agenda fixa', 20, false, false, $d$t.id::text$d$),
('reserva', 'Reserva', 21, false, true,
  $d$coalesce((select p.nome from public.prestador p where p.id = t.prestador_id), 'Reserva') || ' · '
     || priv.mt_reais(t.valor_mensal) || ' por mês'$d$),
('reserva_van', 'Divisão da reserva por van', 22, false, false, $d$t.id::text$d$),
-- lançamentos
('atendimento', 'Atendimento', 30, true, true,
  $d$priv.mt_data(t.data) || ' · ' || coalesce((select v.nome from public.van v where v.id = t.van_id), 'sem van') || ' · '
     || coalesce((select c.nome from public.cliente c where c.id = t.cliente_id), '') || ' · ' || t.situacao::text$d$),
('atendimento_item', 'Serviço do atendimento', 31, true, false, $d$t.id::text$d$),
('atendimento_item_valor', 'Valor de serviço do atendimento', 32, true, false, $d$t.id::text$d$),
('atendimento_evento', 'Registro da van', 33, true, false, $d$t.id::text$d$),
('atendimento_correcao', 'Correção de atendimento', 34, true, false, $d$t.id::text$d$),
('comissao', 'Comissão lançada', 35, true, true,
  $d$coalesce((select priv.mt_data(a.data) from public.atendimento a where a.id = t.atendimento_id), '') || ' · '
     || coalesce((select p.nome from public.prestador p where p.id = t.prestador_id), 'sem prestador') || ' · ' || priv.mt_reais(t.valor)$d$),
('pedido_encaixe', 'Pedido a encaixar', 36, true, true,
  $d$priv.mt_data(t.data_pedido) || ' · ' || coalesce((select c.nome from public.cliente c where c.id = t.cliente_id), '')
     || coalesce(' · ' || left(t.pedido, 60), '')$d$),
('disponibilidade', 'Disponibilidade do prestador', 37, true, true,
  $d$priv.mt_data(t.data) || ' · ' || coalesce((select p.nome from public.prestador p where p.id = t.prestador_id), '')$d$),
('escala', 'Escala', 38, true, true,
  $d$priv.mt_data(t.data) || ' · ' || coalesce((select v.nome from public.van v where v.id = t.van_id), '') || ' · '
     || coalesce((select p.nome from public.prestador p where p.id = t.prestador_id), '') || ' · ' || t.funcao::text$d$),
('caixa_van', 'Caixa da van', 39, true, true,
  $d$priv.mt_data(t.data) || ' · ' || coalesce((select v.nome from public.van v where v.id = t.van_id), '')$d$),
('movimento_caixa', 'Movimento de caixa', 40, true, true,
  $d$coalesce((select priv.mt_data(x.data) || ' · ' || coalesce((select v.nome from public.van v where v.id = x.van_id), '')
              from public.caixa_van x where x.id = t.caixa_van_id), '') || ' · ' || t.tipo::text || ' · ' || priv.mt_reais(t.valor)
     || coalesce(' · ' || t.descricao, '')$d$),
('vale', 'Vale', 41, true, true,
  $d$priv.mt_data(t.data) || ' · ' || coalesce((select p.nome from public.prestador p where p.id = t.prestador_id), '') || ' · '
     || priv.mt_reais(t.valor)$d$),
('ponto', 'Ponto', 42, true, true,
  $d$priv.mt_data(t.data) || ' · ' || coalesce((select p.nome from public.prestador p where p.id = t.prestador_id), '')$d$),
('ponto_marcacao', 'Marcação de ponto', 43, true, false, $d$t.id::text$d$),
('semana_pagamento', 'Semana de pagamento', 44, true, true,
  $d$'semana de ' || priv.mt_data(t.semana) || ' · ' || coalesce((select p.nome from public.prestador p where p.id = t.prestador_id), '')$d$),
('fatura', 'Fatura', 45, true, true,
  $d$to_char(t.mes, 'MM/YYYY') || ' · ' || coalesce((select c.nome from public.cliente c where c.id = t.cliente_id), '') || ' · '
     || priv.mt_reais(t.total)$d$),
('fatura_ajuste', 'Ajuste de fatura', 46, true, true,
  $d$coalesce((select to_char(f.mes, 'MM/YYYY') || ' · ' || coalesce((select c.nome from public.cliente c where c.id = f.cliente_id), '')
              from public.fatura f where f.id = t.fatura_id), '') || ' · ' || priv.mt_reais(t.valor) || coalesce(' · ' || t.motivo, '')$d$),
('pagamento', 'Pagamento', 47, true, true,
  $d$priv.mt_data(t.data) || ' · ' || coalesce((select c.nome from public.fatura f join public.cliente c on c.id = f.cliente_id
                                                where f.id = t.fatura_id), '') || ' · ' || priv.mt_reais(t.valor)$d$),
('lancamento_financeiro', 'Despesa ou receita', 48, true, true,
  $d$priv.mt_data(t.data) || ' · ' || coalesce(t.tipo, '') || ' · ' || coalesce(t.descricao, '') || ' · ' || priv.mt_reais(t.valor)$d$),
('lancamento_rateio', 'Divisão de despesa por van', 49, true, false, $d$t.id::text$d$),
('reserva_movimento', 'Movimento da reserva', 50, true, true,
  $d$priv.mt_data(t.data) || ' · ' || t.tipo || ' · ' || priv.mt_reais(t.valor)$d$),
('mes_financeiro', 'Fechamento do mês', 51, true, true, $d$to_char(t.mes, 'MM/YYYY') || ' · ' || t.situacao::text$d$),
('mes_financeiro_van', 'Fechamento do mês por van', 52, true, false, $d$t.id::text$d$),
('mes_reabertura', 'Reabertura de mês', 53, true, false, $d$t.id::text$d$),
('aviso', 'Aviso do sino', 54, true, true, $d$priv.mt_data(t.data) || ' · ' || left(coalesce(t.texto, t.tipo), 80)$d$);

-- ---------------------------------------------------------------------------------------------------------
-- Guarda e exceção das travas
-- ---------------------------------------------------------------------------------------------------------

-- administrador da empresa, com a fase de testes ligada; devolve a empresa
create function priv.mt_guarda() returns uuid
language plpgsql security definer set search_path = '' as $$
declare v_emp uuid := priv.empresa_id();
begin
  if v_emp is null or not priv.is_admin() then
    raise exception 'Sem permissão' using errcode = '42501';
  end if;
  if not coalesce((select e.modo_teste from public.empresa e where e.id = v_emp), false) then
    raise exception 'A fase de testes foi encerrada: nada mais se exclui' using errcode = '22023';
  end if;
  return v_emp;
end $$;
revoke execute on function priv.mt_guarda() from public, anon, authenticated;

-- verdadeiro só dentro das funções de exclusão da fase de testes (GUC local) e para empresa em modo_teste.
-- Chamada pelas travas (todas security definer); authenticated não executa (lista do teste 030).
create function priv.mt_excluindo(p_empresa uuid) returns boolean
language plpgsql stable security definer set search_path = '' as $$
begin
  if coalesce(current_setting('pet.modo_teste_excluindo', true), '') <> 'on' then
    return false;
  end if;
  return priv.is_admin() and exists (select 1 from public.empresa e where e.id = p_empresa and e.modo_teste);
end $$;
revoke execute on function priv.mt_excluindo(uuid) from public, anon, authenticated;

-- mês fechado: igual à 0073/anteriores, mais a exceção da fase de testes
create or replace function priv.recusar_mes_fechado(p_empresa uuid, p_data date) returns void
language plpgsql set search_path = '' as $$
begin
  if p_data is null then
    return;
  end if;
  -- acesso encerrado no meio da chamada (sessão apagada, desativado): a escrita pode já ter passado pela
  -- permissão com a leitura de antes; recusa aqui, sem olhar o mês
  if auth.uid() is not null and priv.empresa_id() is null then
    raise exception 'Sem permissão' using errcode = '42501';
  end if;
  if auth.uid() is not null and priv.empresa_id() is distinct from p_empresa then
    return;   -- não é da empresa da linha: a RLS recusa, sem dizer nada do mês
  end if;
  if priv.mt_excluindo(p_empresa) then
    return;   -- fase de testes: excluir_registro / apagar_lancamentos apagam também mês fechado (U15)
  end if;
  perform pg_advisory_xact_lock_shared(priv.chave_mes(p_empresa, p_data));
  if priv.mes_fechado(p_empresa, p_data) then
    raise exception 'O mês % está fechado: reabra o mês para alterar', to_char(p_data, 'MM/YYYY') using errcode = '22023';
  end if;
end $$;

-- vale do caixa: igual, mais a exceção da fase de testes (o vale ligado vai junto, pela chave estrangeira).
-- Passa a security definer para chamar priv.mt_excluindo (só lê old/new e a empresa).
create or replace function priv.movimento_vale_fixo() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'DELETE' then
    if old.tipo = 'vale' and not priv.mt_excluindo(old.empresa_id) then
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

-- escala: na exclusão da fase de testes não refaz linha a linha (inseriria comissão/aviso apontando para o que
-- ainda vai ser apagado); a função de exclusão refaz no fim, para as vans e dias que sobraram
create or replace function priv.escala_refaz_comissoes() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_n int := 0;
  r   record;
begin
  if tg_op = 'DELETE' and priv.mt_excluindo(old.empresa_id) then
    return null;
  end if;
  -- só a pessoa de banho e tosa conta (motorista nunca tem comissão)
  if tg_op = 'UPDATE' and (new.prestador_id, new.funcao = 'motorista', new.van_id, new.data)
                          is not distinct from (old.prestador_id, old.funcao = 'motorista', old.van_id, old.data) then
    return null;   -- nada mudou (ou só banhista ↔ tosador da mesma pessoa)
  end if;
  for r in
    select distinct x.data, x.van_id, x.empresa_id from (
      select new.data, new.van_id, new.empresa_id where tg_op <> 'DELETE' and new.funcao <> 'motorista'
      union all
      select old.data, old.van_id, old.empresa_id where tg_op <> 'INSERT' and old.funcao <> 'motorista'
    ) x
  loop
    perform priv.travar_escala(r.van_id, r.data);
    v_n := priv.refazer_comissoes(r.data, r.van_id);
    if v_n > 0 and not exists (select 1 from public.aviso where tipo = 'comissoes_refeitas' and van_id = r.van_id
                                 and data = r.data and resolvido_em is null) then
      insert into public.aviso (empresa_id, tipo, van_id, data, texto)
      values (r.empresa_id, 'comissoes_refeitas', r.van_id, r.data,
              format('%s em %s: a escala mudou e as comissões de %s atendimento(s) foram refeitas (as definidas à mão ficaram).',
                     (select nome from public.van where id = r.van_id), to_char(r.data, 'DD/MM'), v_n));
    end if;
  end loop;
  return null;
end $$;

-- ---------------------------------------------------------------------------------------------------------
-- Motor: pg_temp.mt_alvo (tabela, id, nivel) com as linhas de partida no nível 0; expande pelas chaves
-- estrangeiras que apontam para cada tabela (menos "on delete set null", que o banco resolve), sempre filtrando
-- a empresa; nível = caminho mais longo, para apagar de baixo para cima. Ciclo = recusa (nunca laço sem fim).
-- ---------------------------------------------------------------------------------------------------------
create function priv.mt_preparar() returns void
language plpgsql security definer set search_path = '' as $$
begin
  drop table if exists pg_temp.mt_alvo;
  create temporary table mt_alvo (tabela text not null, id uuid not null, nivel int not null,
                                  primary key (tabela, id)) on commit drop;
end $$;

create function priv.mt_expandir(p_emp uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_nivel int := 0;
  r       record;
  v_fora  record;
begin
  loop
    for r in
      select distinct a.tabela as pai, ch.relname::text as filho, att.attname::text as coluna
      from (select distinct m.tabela from pg_temp.mt_alvo m where m.nivel = v_nivel) a
      join pg_catalog.pg_class p on p.relname = a.tabela and p.relnamespace = 'public'::regnamespace
      join pg_catalog.pg_attribute pid on pid.attrelid = p.oid and pid.attname = 'id'
      join pg_catalog.pg_constraint k on k.confrelid = p.oid and k.contype = 'f' and k.confdeltype <> 'n'
      join pg_catalog.pg_class ch on ch.oid = k.conrelid and ch.relnamespace = 'public'::regnamespace
      cross join lateral generate_subscripts(k.confkey, 1) i
      join pg_catalog.pg_attribute att on att.attrelid = k.conrelid and att.attnum = k.conkey[i]
      where k.confkey[i] = pid.attnum
    loop
      execute format(
        'insert into pg_temp.mt_alvo as m (tabela, id, nivel)
         select %L, c.id, %s from public.%I c
         where c.%I in (select x.id from pg_temp.mt_alvo x where x.tabela = %L and x.nivel = %s) and c.empresa_id = $1
         on conflict (tabela, id) do update set nivel = excluded.nivel where m.nivel < excluded.nivel',
        r.filho, v_nivel + 1, r.filho, r.coluna, r.pai, v_nivel) using p_emp;
    end loop;
    exit when not exists (select 1 from pg_temp.mt_alvo m where m.nivel = v_nivel + 1);
    v_nivel := v_nivel + 1;
    if v_nivel > 40 then
      raise exception 'Não deu para excluir: as ligações entre os registros formam um ciclo' using errcode = '22023';
    end if;
  end loop;

  -- o que está fora da lista branca nunca vai junto: recusa
  for v_fora in
    select m.tabela, count(*) as n from pg_temp.mt_alvo m
    where not exists (select 1 from priv.modo_teste_tipo t where t.tabela = m.tabela)
    group by m.tabela order by 1 limit 1
  loop
    if v_fora.tabela = 'usuario' then
      raise exception 'Não dá para excluir: % acesso(s) de login usa(m) este registro. Em Acessos, troque a van do acesso antes.',
        v_fora.n using errcode = '22023';
    end if;
    raise exception 'Não dá para excluir: % registro(s) de "%" dependem dele e não podem ser apagados', v_fora.n, v_fora.tabela
      using errcode = '22023';
  end loop;
  -- categoria fixa do sistema continua protegida
  for v_fora in
    select g.nome from pg_temp.mt_alvo m join public.categoria_gasto g on g.id = m.id
    where m.tabela = 'categoria_gasto' and g.codigo is not null limit 1
  loop
    raise exception 'A categoria % é fixa e não pode ser apagada', v_fora.nome using errcode = '22023';
  end loop;
end $$;

-- contagem por tipo do que está em mt_alvo
create function priv.mt_contar() returns table (tabela text, rotulo text, quantidade int)
language plpgsql security definer set search_path = '' as $$
begin
  return query
  select m.tabela, coalesce(t.rotulo, m.tabela), count(*)::int
  from pg_temp.mt_alvo m left join priv.modo_teste_tipo t on t.tabela = m.tabela
  group by m.tabela, t.rotulo, t.ordem
  order by min(m.nivel), t.ordem;
end $$;

-- apaga o que está em mt_alvo, de baixo para cima; refaz no fim as comissões das vans/dias cuja escala saiu
create function priv.mt_apagar(p_emp uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare r record;
begin
  perform set_config('pet.modo_teste_excluindo', 'on', true);
  drop table if exists pg_temp.mt_escala;
  create temporary table mt_escala on commit drop as
    select distinct e.data, e.van_id from public.escala e
    join pg_temp.mt_alvo m on m.tabela = 'escala' and m.id = e.id
    where e.funcao <> 'motorista';

  for r in select distinct m.nivel, m.tabela from pg_temp.mt_alvo m order by m.nivel desc, m.tabela loop
    execute format('delete from public.%I t where t.empresa_id = $1
                    and t.id in (select x.id from pg_temp.mt_alvo x where x.tabela = %L and x.nivel = %s)',
                   r.tabela, r.tabela, r.nivel) using p_emp;
  end loop;

  for r in select s.data, s.van_id from pg_temp.mt_escala s
           where exists (select 1 from public.van v where v.id = s.van_id) loop
    perform priv.travar_escala(r.van_id, r.data);
    perform priv.refazer_comissoes(r.data, r.van_id);
  end loop;
  perform set_config('pet.modo_teste_excluindo', 'off', true);
end $$;

create function priv.mt_partida(p_emp uuid, p_tabela text, p_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare v_ok boolean;
begin
  if not exists (select 1 from priv.modo_teste_tipo t where t.tabela = p_tabela) then
    raise exception 'Esse tipo de registro não se exclui' using errcode = '22023';
  end if;
  execute format('select exists (select 1 from public.%I t where t.id = $1 and t.empresa_id = $2)', p_tabela)
    into v_ok using p_id, p_emp;
  if not v_ok then
    raise exception 'Registro não encontrado' using errcode = 'P0002';
  end if;
  perform priv.mt_preparar();
  insert into pg_temp.mt_alvo (tabela, id, nivel) values (p_tabela, p_id, 0);
  perform priv.mt_expandir(p_emp);
end $$;

revoke execute on function priv.mt_preparar(), priv.mt_expandir(uuid), priv.mt_contar(), priv.mt_apagar(uuid),
  priv.mt_partida(uuid, text, uuid) from public, anon, authenticated;

-- ---------------------------------------------------------------------------------------------------------
-- RPCs (só administrador, só com modo_teste)
-- ---------------------------------------------------------------------------------------------------------

-- tipos da lista suspensa
create function public.modo_teste_tipos() returns table (tabela text, rotulo text, lancamento boolean)
language plpgsql security definer set search_path = '' as $$
begin
  perform priv.mt_guarda();
  return query select t.tabela, t.rotulo, t.lancamento from priv.modo_teste_tipo t where t.no_menu order by t.ordem;
end $$;

-- registros de um tipo, para a lista com busca (mais novos primeiro)
create function public.modo_teste_registros(p_tabela text) returns table (id uuid, descricao text)
language plpgsql security definer set search_path = '' as $$
declare
  v_emp uuid := priv.mt_guarda();
  v_desc text;
begin
  select t.descricao into v_desc from priv.modo_teste_tipo t where t.tabela = p_tabela;
  if v_desc is null then
    raise exception 'Esse tipo de registro não se exclui' using errcode = '22023';
  end if;
  return query execute format('select t.id, (%s)::text from public.%I t where t.empresa_id = $1
                               order by t.created_at desc, t.id limit 3000', v_desc, p_tabela) using v_emp;
end $$;

-- quantos registros de cada tipo vão junto (o próprio incluído)
create function public.previa_exclusao(p_tabela text, p_id uuid) returns table (tabela text, rotulo text, quantidade int)
language plpgsql security definer set search_path = '' as $$
declare v_emp uuid := priv.mt_guarda();
begin
  perform priv.mt_partida(v_emp, p_tabela, p_id);
  return query select * from priv.mt_contar();
end $$;

-- exclui o registro e tudo que depende dele; devolve o que foi apagado
create function public.excluir_registro(p_tabela text, p_id uuid) returns table (tabela text, rotulo text, quantidade int)
language plpgsql security definer set search_path = '' as $$
declare v_emp uuid := priv.mt_guarda();
begin
  perform priv.mt_partida(v_emp, p_tabela, p_id);
  perform priv.mt_apagar(v_emp);
  return query select * from priv.mt_contar();
end $$;

-- apaga todos os lançamentos da empresa (mantém os cadastros); confirmação digitando APAGAR
create function public.apagar_lancamentos(p_confirmacao text) returns int
language plpgsql security definer set search_path = '' as $$
declare
  v_emp uuid := priv.mt_guarda();
  r     record;
  v_n   int;
begin
  if upper(btrim(coalesce(p_confirmacao, ''))) <> 'APAGAR' then
    raise exception 'Para apagar, digite APAGAR' using errcode = '22023';
  end if;
  perform priv.mt_preparar();
  for r in select t.tabela from priv.modo_teste_tipo t where t.lancamento loop
    execute format('insert into pg_temp.mt_alvo (tabela, id, nivel) select %L, t.id, 0 from public.%I t where t.empresa_id = $1
                    on conflict do nothing', r.tabela, r.tabela) using v_emp;
  end loop;
  perform priv.mt_expandir(v_emp);
  select count(*) into v_n from pg_temp.mt_alvo;
  perform priv.mt_apagar(v_emp);
  return v_n;
end $$;

-- encerra a fase de testes para sempre; confirmação digitando ENCERRAR
create function public.encerrar_modo_teste(p_confirmacao text) returns void
language plpgsql security definer set search_path = '' as $$
declare v_emp uuid := priv.mt_guarda();
begin
  if upper(btrim(coalesce(p_confirmacao, ''))) <> 'ENCERRAR' then
    raise exception 'Para encerrar, digite ENCERRAR' using errcode = '22023';
  end if;
  update public.empresa set modo_teste = false where id = v_emp;
end $$;

revoke execute on function public.modo_teste_tipos(), public.modo_teste_registros(text), public.previa_exclusao(text, uuid),
  public.excluir_registro(text, uuid), public.apagar_lancamentos(text), public.encerrar_modo_teste(text) from public, anon;
grant execute on function public.modo_teste_tipos(), public.modo_teste_registros(text), public.previa_exclusao(text, uuid),
  public.excluir_registro(text, uuid), public.apagar_lancamentos(text), public.encerrar_modo_teste(text) to authenticated;
