-- U92 (Tata 22/12): os 14 Poodle/Schnauzer que vieram do Pet Control sem raça definida passam para porte P
-- (quase todo Poodle e Schnauzer atendido em casa é Toy ou Miniatura). Só quem ainda está como veio da migração
-- (porte M e sem raça), para não desfazer ajuste feito no app. Em outro banco (teste) os ids não existem: não faz nada.
update public.pet p set porte = 'P'
from (values
  ('b7eb3691-9b6b-5c19-a9fd-3ee5e81581f3'::uuid),
  ('a4e3ee30-31cb-51dd-914b-a2c7d118f29c'::uuid),
  ('89456911-bdaa-550d-a80d-2d74f2cd6b88'::uuid),
  ('12927620-5a20-5713-abd2-3348c435b24e'::uuid),
  ('627ee36e-a851-53af-88ab-12051015f2fc'::uuid),
  ('941f8616-09dc-55f8-ad15-68253c4de402'::uuid),
  ('a27ee1db-f0a9-5c1e-9175-8aa9e7782b12'::uuid),
  ('05366663-593b-50b4-b62a-a5aa208946ff'::uuid),
  ('458d2d05-dd66-5bd9-968c-e8253daaead2'::uuid),
  ('3bf5b31c-ac08-5dd3-8038-45cc8429c795'::uuid),
  ('33cbfb80-3c03-5b02-90a9-8c83c79472ee'::uuid),
  ('eefe7176-2c9b-5ccd-a191-c41226ea3f7a'::uuid),
  ('348eac17-58c1-5443-b8f3-6f058e89d7a0'::uuid),
  ('cce20a32-04d8-565a-844b-be48764b1f87'::uuid)
) alvo(id)
where p.id = alvo.id and p.porte = 'M' and p.raca_id is null;
