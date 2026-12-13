-- 0155 · Recibo de distribuição de lucros (U34; requisitos Financeiro → Retirada do sócio → Recibo)
-- Só o administrador. A van não lê nada disso (empresa_le deixa a van ler a empresa, mas os campos novos são só
-- endereço e cidade do recibo, que já aparecem em documentos da empresa; o número inicial não é segredo).
-- - empresa: endereco (pode ter duas linhas), cidade_recibo (a cidade que vai antes da data) e
--   recibo_numero_inicial (o primeiro número do sistema: continua a numeração dos recibos de papel; o Carlos digita).
-- - recibo_distribuicao: cada recibo emitido (sócio, mês, número sequencial por empresa, valor). Só a função grava.
-- - gerar_recibo_distribuicao(mes, sócio): distribuição confirmada do sócio no mês (valor − pró-labore) > 0.
--   Já existe recibo do mês com o mesmo valor: devolve o mesmo número. Valor mudou: recibo novo (número novo) e
--   devolve o número e o valor do anterior para a tela avisar. PROVISÓRIA (D-172): o recibo anterior continua
--   guardado (não é apagado nem marcado como cancelado).

alter table public.empresa
  add column endereco              text check (endereco is null or length(endereco) <= 300),
  add column cidade_recibo         text check (cidade_recibo is null or length(cidade_recibo) <= 60),
  add column recibo_numero_inicial int check (recibo_numero_inicial is null or recibo_numero_inicial between 1 and 999999);

create table public.recibo_distribuicao (
  id          uuid primary key default gen_random_uuid(),
  empresa_id  uuid not null default priv.empresa_id() references public.empresa(id),
  socio_id    uuid not null references public.socio(id),
  mes         date not null check (extract(day from mes) = 1),
  numero      int not null check (numero > 0),
  valor       numeric(12,2) not null check (valor > 0),
  emitido_por uuid references public.usuario(id),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  unique (empresa_id, numero)
);
create index recibo_distribuicao_socio_mes on public.recibo_distribuicao (socio_id, mes);
select priv.preparar_tabela('public.recibo_distribuicao'::regclass);
select priv.politica_admin('public.recibo_distribuicao'::regclass);
select priv.fk_empresa('public.recibo_distribuicao'::regclass, 'socio_id', 'public.socio'::regclass);
select priv.fk_empresa('public.recibo_distribuicao'::regclass, 'emitido_por', 'public.usuario'::regclass);
revoke insert, update, delete, truncate on public.recibo_distribuicao from authenticated, anon;

insert into priv.modo_teste_tipo (tabela, rotulo, ordem, lancamento, no_menu, descricao) values
('recibo_distribuicao', 'Recibo de distribuição de lucros', 57, true, false,
  $d$'Nº ' || t.numero || ' · ' || to_char(t.mes, 'MM/YYYY') || ' · ' || priv.mt_reais(t.valor)$d$);

create function public.gerar_recibo_distribuicao(p_mes date, p_socio uuid) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_empresa uuid := priv.empresa_id();
  v_ini     date := date_trunc('month', p_mes)::date;
  v_e       public.empresa;
  v_s       public.socio;
  v_dist    numeric;
  v_ant     public.recibo_distribuicao;
  v_rec     public.recibo_distribuicao;
begin
  if not priv.is_admin() then
    raise exception 'Sem permissão' using errcode = '42501';
  end if;
  if v_ini is null then
    raise exception 'Diga o mês' using errcode = '22023';
  end if;
  -- trava a empresa: dois recibos ao mesmo tempo não pegam o mesmo número
  select * into v_e from public.empresa where id = v_empresa for update;
  select * into v_s from public.socio where id = p_socio and empresa_id = v_empresa;
  if v_s.id is null then
    raise exception 'Sócio não encontrado' using errcode = '22023';
  end if;
  select r.valor - r.pro_labore into v_dist
  from public.retirada_socio_mes r
  where r.empresa_id = v_empresa and r.socio_id = p_socio and r.mes = v_ini;
  if v_dist is null then
    raise exception 'Confirme a retirada de % em %/% antes do recibo', v_s.nome,
      to_char(v_ini, 'MM'), to_char(v_ini, 'YYYY') using errcode = '22023';
  end if;
  if v_dist <= 0 then
    raise exception '% não teve distribuição de lucros em %/% (só pró-labore)', v_s.nome,
      to_char(v_ini, 'MM'), to_char(v_ini, 'YYYY') using errcode = '22023';
  end if;

  select * into v_ant from public.recibo_distribuicao
  where empresa_id = v_empresa and socio_id = p_socio and mes = v_ini
  order by numero desc limit 1;

  if v_ant.id is not null and v_ant.valor = v_dist then
    v_rec := v_ant;
    v_ant := null;
  else
    if not exists (select 1 from public.recibo_distribuicao where empresa_id = v_empresa)
       and v_e.recibo_numero_inicial is null then
      raise exception 'Digite o número do primeiro recibo em Cadastros › Empresa (continua a numeração de papel)'
        using errcode = '22023';
    end if;
    insert into public.recibo_distribuicao (empresa_id, socio_id, mes, numero, valor, emitido_por)
    values (v_empresa, p_socio, v_ini,
            coalesce((select max(numero) + 1 from public.recibo_distribuicao where empresa_id = v_empresa),
                     v_e.recibo_numero_inicial),
            v_dist, auth.uid())
    returning * into v_rec;
  end if;

  return jsonb_build_object(
    'numero', v_rec.numero,
    'valor', v_rec.valor,
    'mes', v_rec.mes,
    'socio', jsonb_build_object('nome', v_s.nome, 'cpf', v_s.cpf),
    'empresa', jsonb_build_object('nome', v_e.nome, 'razao_social', v_e.razao_social, 'cnpj', v_e.cnpj,
                                  'endereco', v_e.endereco, 'cidade', v_e.cidade_recibo),
    'anterior', case when v_ant.id is null then null
                     else jsonb_build_object('numero', v_ant.numero, 'valor', v_ant.valor) end);
end $$;
revoke execute on function public.gerar_recibo_distribuicao(date, uuid) from public, anon;
grant execute on function public.gerar_recibo_distribuicao(date, uuid) to authenticated;
