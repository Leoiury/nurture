-- Alteração temporária da escala (o "recesso por profissional"): num período, o
-- profissional trabalha em outra escala, ou em nenhum horário (férias, licença). Vale no
-- lugar da escala semanal nesses dias. Cadastrada por ADM e recepção. Os atendimentos já
-- marcados não mudam sozinhos: a tela lista os que caem fora, para revisar.

-- ADM e recepção (perfil limitado): a "gestão" da clínica, sem o financeiro.
create function eh_gestao() returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select exists (select 1 from usuarios where id = auth.uid() and perfil in ('adm', 'limitado') and ativo)
$$;
revoke all on function eh_gestao() from public, anon;
grant execute on function eh_gestao() to authenticated;

create table escalas_temporarias (
  id uuid primary key default gen_random_uuid(),
  profissional_id uuid not null references profissionais on delete cascade,
  data_inicio date not null,
  data_fim date not null,
  motivo text not null check (length(trim(motivo)) > 0),
  -- [{ "dia_semana": 1, "hora_inicio": "08:00", "hora_fim": "12:00" }, ...]; vazio: sem horário nenhum.
  intervalos jsonb not null default '[]'::jsonb check (jsonb_typeof(intervalos) = 'array'),
  criado_por uuid references usuarios on delete set null default auth.uid(),
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now(),
  check (data_fim >= data_inicio)
);
create index on escalas_temporarias (profissional_id, data_inicio, data_fim);

alter table escalas_temporarias enable row level security;
create policy "autenticados: leem" on escalas_temporarias for select to authenticated using (true);
create policy "gestão: altera" on escalas_temporarias for all to authenticated using (eh_gestao()) with check (eh_gestao());

create trigger avisar_agenda after insert or update or delete on escalas_temporarias
  for each statement execute function marcar_mudanca_na_agenda();

-- Cria (sem p_id) ou altera. Confere intervalos e que não há outra alteração do mesmo
-- profissional no período.
create function salvar_escala_temporaria(
  p_profissional uuid,
  p_inicio date,
  p_fim date,
  p_motivo text,
  p_intervalos jsonb,
  p_id uuid default null
) returns uuid
language plpgsql security invoker set search_path = public, pg_temp as $$
declare
  salvo uuid;
begin
  if not eh_gestao() then
    raise exception 'Apenas a recepção e os administradores alteram a escala.';
  end if;
  if p_fim < p_inicio then
    raise exception 'O fim do período vem antes do início.';
  end if;
  if length(trim(coalesce(p_motivo, ''))) = 0 then
    raise exception 'Informe o motivo (férias, licença, outro horário…).';
  end if;
  if jsonb_typeof(p_intervalos) <> 'array' then
    raise exception 'Escala inválida.';
  end if;
  if exists (
    select 1 from jsonb_array_elements(p_intervalos) i
     where (i ->> 'dia_semana')::smallint not between 0 and 6
        or (i ->> 'hora_fim')::time <= (i ->> 'hora_inicio')::time
  ) then
    raise exception 'Há um intervalo inválido na escala.';
  end if;
  if exists (
    select 1 from jsonb_array_elements(p_intervalos) a, jsonb_array_elements(p_intervalos) b
     where a <> b and a ->> 'dia_semana' = b ->> 'dia_semana'
       and (a ->> 'hora_inicio')::time < (b ->> 'hora_fim')::time and (b ->> 'hora_inicio')::time < (a ->> 'hora_fim')::time
  ) then
    raise exception 'Há intervalos sobrepostos na escala.';
  end if;
  if exists (
    select 1 from escalas_temporarias e
     where e.profissional_id = p_profissional and e.id is distinct from p_id
       and e.data_inicio <= p_fim and p_inicio <= e.data_fim
  ) then
    raise exception 'Já existe uma alteração da escala desse profissional nesse período.';
  end if;

  if p_id is null then
    insert into escalas_temporarias (profissional_id, data_inicio, data_fim, motivo, intervalos)
    values (p_profissional, p_inicio, p_fim, trim(p_motivo), p_intervalos)
    returning id into salvo;
  else
    update escalas_temporarias
       set data_inicio = p_inicio, data_fim = p_fim, motivo = trim(p_motivo), intervalos = p_intervalos, atualizado_em = now()
     where id = p_id and profissional_id = p_profissional
    returning id into salvo;
    if salvo is null then
      raise exception 'Alteração da escala não encontrada.';
    end if;
  end if;
  return salvo;
end;
$$;
revoke all on function salvar_escala_temporaria(uuid, date, date, text, jsonb, uuid) from public, anon;
grant execute on function salvar_escala_temporaria(uuid, date, date, text, jsonb, uuid) to authenticated;
