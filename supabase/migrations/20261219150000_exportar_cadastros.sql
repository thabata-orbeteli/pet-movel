-- Botão "Baixar todos os cadastros" na tela Clientes (Thábata 19/12): o Carlos confere tudo o que existe hoje
-- no app numa planilha. Só leitura e só admin. Devolve um JSON só (sem o limite de 1000 linhas da API);
-- a planilha é montada no navegador (web/src/lib/exportarCadastros.ts). to_jsonb da linha inteira para
-- não quebrar quando uma tabela ganhar coluna.
create function public.exportar_cadastros() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_empresa uuid := priv.empresa_id();
  v_hoje    date := priv.hoje();
begin
  if not priv.is_admin() then
    raise exception 'Sem permissão' using errcode = '42501';
  end if;
  return jsonb_build_object(
    'gerado_em', now(),
    'clientes', coalesce((select jsonb_agg(to_jsonb(c) || jsonb_build_object(
        'cond_nome', co.nome, 'cond_tipo', co.tipo,
        'ult_finalizado', (select max(a.data) from public.atendimento a
                           where a.cliente_id = c.id and a.situacao = 'finalizado'),
        'prox_agendado', (select min(a.data) from public.atendimento a
                          where a.cliente_id = c.id and a.situacao in ('agendado', 'em_andamento') and a.data >= v_hoje),
        'qtd_finalizados', (select count(*) from public.atendimento a
                            where a.cliente_id = c.id and a.situacao = 'finalizado')))
      from public.cliente c left join public.condominio co on co.id = c.condominio_id
      where c.empresa_id = v_empresa), '[]'),
    'enderecos', coalesce((select jsonb_agg(to_jsonb(e) || jsonb_build_object('cond_nome', co.nome))
      from public.endereco_cliente e left join public.condominio co on co.id = e.condominio_id
      where e.empresa_id = v_empresa), '[]'),
    'contatos', coalesce((select jsonb_agg(to_jsonb(t)) from public.contato t where t.empresa_id = v_empresa), '[]'),
    'pets', coalesce((select jsonb_agg(to_jsonb(p) || jsonb_build_object('raca_nome', r.nome, 'especie_nome', e.nome))
      from public.pet p left join public.raca r on r.id = p.raca_id left join public.especie e on e.id = p.especie_id
      where p.empresa_id = v_empresa), '[]'),
    'agenda_fixa', coalesce((select jsonb_agg(to_jsonb(r) || jsonb_build_object('van_nome', v.nome))
      from public.recorrencia r join public.van v on v.id = r.van_id
      where r.empresa_id = v_empresa and (r.vigencia_fim is null or r.vigencia_fim > v_hoje)), '[]'),
    'mensais', coalesce((select jsonb_agg(to_jsonb(m)) from public.cliente_mensal m where m.empresa_id = v_empresa), '[]'),
    'nf', coalesce((select jsonb_agg(to_jsonb(n)) from public.cliente_nf n where n.empresa_id = v_empresa), '[]'),
    'agendamentos', coalesce((select jsonb_agg(jsonb_build_object('cliente_id', a.cliente_id, 'data', a.data, 'van', v.nome,
        'ordem', a.ordem, 'situacao', a.situacao, 'origem', a.origem, 'janela_inicio', a.janela_inicio, 'janela_fim', a.janela_fim,
        'servicos', (select string_agg(p.nome || ': ' || s.nome, '; ' order by p.nome, s.nome)
                     from public.atendimento_item i join public.pet p on p.id = i.pet_id join public.servico s on s.id = i.servico_id
                     where i.atendimento_id = a.id))
        order by a.data, v.nome, a.ordem)
      from public.atendimento a join public.van v on v.id = a.van_id
      where a.empresa_id = v_empresa and a.data between v_hoje and v_hoje + 60 and a.situacao <> 'cancelado'), '[]')
  );
end $$;

revoke execute on function public.exportar_cadastros() from public, anon, authenticated;
grant execute on function public.exportar_cadastros() to authenticated;
