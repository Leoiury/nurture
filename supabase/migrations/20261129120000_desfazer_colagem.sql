-- Desfazer uma colagem (Ctrl+V na agenda): exclui os atendimentos que acabaram de ser
-- criados por ela. Só vale logo depois (15 minutos), enquanto todos ainda estão marcados,
-- e, para o profissional, só nos dele. Sem aviso nas Notificações: é um engano desfeito,
-- não uma exclusão de agenda.

create function desfazer_colagem(p_ids uuid[]) returns integer
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  pedidos uuid[] := array(select distinct unnest(p_ids));
  alvos uuid[];
begin
  if auth.uid() is null then
    raise exception 'Sem acesso.';
  end if;
  alvos := array(
    select a.id
      from atendimentos a
     where a.id = any (pedidos)
       and a.excluido_em is null
       and a.status = 'marcado'
       and a.criado_em > now() - interval '15 minutes'
       and (
         not eh_profissional()
         or exists (select 1 from atendimento_profissionais ap where ap.atendimento_id = a.id and ap.profissional_id = meu_profissional())
       )
  );
  if cardinality(alvos) <> cardinality(pedidos) then
    raise exception 'Não dá mais para desfazer: passou o tempo ou algum atendimento já mudou.';
  end if;
  update atendimentos
     set excluido_em = now(), excluido_por = auth.uid(), motivo_exclusao = 'Colagem desfeita'
   where id = any (alvos);
  return cardinality(alvos);
end;
$$;

revoke all on function desfazer_colagem(uuid[]) from public, anon;
grant execute on function desfazer_colagem(uuid[]) to authenticated;
