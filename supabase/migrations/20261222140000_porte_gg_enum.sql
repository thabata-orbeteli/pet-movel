-- U93 (Tata 22/12): porte GG (adulto acima de 40 kg). Valor novo do enum numa migration só; o uso vem na seguinte.
alter type public.porte add value if not exists 'GG';
