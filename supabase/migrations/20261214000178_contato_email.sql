-- 0178 · Agenda de contatos de e-mail (Tata 14/12: "na contabilidade, eu tenho vários e-mails que falo"):
-- quem não é cliente nem prestador (contador, fornecedor, banco…). Nome, e-mail e um grupo opcional
-- ("Contabilidade"); no "Para" do menu E-mail o grupo sugere todos os e-mails dele de uma vez. Só o admin.
create table public.contato_email (
  id          uuid primary key default gen_random_uuid(),
  empresa_id  uuid not null default priv.empresa_id() references public.empresa(id),
  nome        text not null check (length(btrim(nome)) between 1 and 120),
  email       text not null check (email ~ '^[^@\s<>"]+@[^@\s<>"]+\.[^@\s<>"]+$' and length(email) <= 254 and email = lower(email)),
  grupo       text check (grupo is null or length(btrim(grupo)) between 1 and 60),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  unique (empresa_id, email)
);
comment on table public.contato_email is
  'Contato de e-mail que não é cliente nem prestador (contabilidade, fornecedores…), para as sugestões do menu E-mail.';

select priv.preparar_tabela('public.contato_email'::regclass);
select priv.politica_admin('public.contato_email'::regclass);

insert into priv.modo_teste_tipo (tabela, rotulo, ordem, lancamento, no_menu, descricao) values
('contato_email', 'Contato de e-mail', 19, false, true, $d$t.nome || ' <' || t.email || '>'$d$);
