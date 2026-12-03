-- 0015 · Raça do pet tem de ser da mesma espécie (R13)
alter table public.raca add constraint raca_id_especie_uq unique (id, especie_id);
alter table public.pet add constraint pet_raca_da_especie_fk
  foreign key (raca_id, especie_id) references public.raca (id, especie_id);
