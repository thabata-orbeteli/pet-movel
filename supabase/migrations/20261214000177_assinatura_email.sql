-- 0177 · Assinatura do e-mail da empresa (Tata 14/12, "tudo de padrão de e-mail"): texto que o app põe no fim de
-- cada e-mail novo, resposta e encaminhamento escrito pelo falecom. Opcional; só o admin grava (política da empresa).
alter table public.empresa
  add column assinatura_email text check (assinatura_email is null or length(assinatura_email) between 1 and 1000);
