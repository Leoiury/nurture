-- A recepção marca e desmarca "exige guia" nos planos. Ela não lê a tabela planos
-- (tem valores): vê os planos pela view planos_equipe e muda só essa marca por aqui.

create function definir_exige_guia(p_plano uuid, p_exige boolean) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if not eh_gestao() then
    raise exception 'Sem permissão.' using errcode = '42501';
  end if;
  update planos set exige_guia = p_exige where id = p_plano;
  if not found then
    raise exception 'Plano não encontrado.';
  end if;
end;
$$;

revoke all on function definir_exige_guia(uuid, boolean) from public, anon;
grant execute on function definir_exige_guia(uuid, boolean) to authenticated;
