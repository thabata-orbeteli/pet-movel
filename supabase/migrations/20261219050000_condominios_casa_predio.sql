-- Thábata 19/12 (PDF "Melhorias"): condomínio é Casa ou Prédio no cadastro. São de casas: Swiss Park, Central Park,
-- Casa Espaço Cerâmica, Vila Alto das Figueiras, Aromaz, Residencial The Hill, Forest Hills e Terra Bonita.
-- Todos os outros são de prédios. Compara sem maiúsculas e com curinga nas letras acentuadas.
update public.condominio
set tipo = case
  when nome ilike any (array[
    '%swiss park%', '%central park%', '%casa espa_o cer_mica%', '%alto das figueiras%', '%aromaz%',
    '%the hill%', '%forest hills%', '%terra bonita%'
  ]) then 'casas'
  else 'predios'
end
where tipo is distinct from case
  when nome ilike any (array[
    '%swiss park%', '%central park%', '%casa espa_o cer_mica%', '%alto das figueiras%', '%aromaz%',
    '%the hill%', '%forest hills%', '%terra bonita%'
  ]) then 'casas'
  else 'predios'
end;
