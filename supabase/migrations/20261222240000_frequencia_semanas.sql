-- U102 (Tata 22/12): frequência "A cada 3 semanas" / "A cada 4 semanas" (e até 8). Valor novo do tipo numa migration
-- só; o uso vem na seguinte.
alter type public.frequencia add value if not exists 'semanas';
