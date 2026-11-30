-- Agenda em tempo real: quando alguém muda a agenda, as telas abertas se atualizam.
-- O canal não leva dados: uma tabela de uma linha só guarda quando a agenda mudou pela
-- última vez. Quem está com a agenda aberta recebe o aviso pelo Realtime e recarrega a
-- página, que traz só o que cada perfil pode ver (valores continuam fora do alcance de
-- quem não os vê).

create table agenda_mudancas (
  id boolean primary key default true check (id),
  mudou_em timestamptz not null default now()
);
insert into agenda_mudancas default values;

alter table agenda_mudancas enable row level security;
create policy "autenticados: leem" on agenda_mudancas for select to authenticated using (true);
revoke all on agenda_mudancas from anon;
grant select on agenda_mudancas to authenticated;

-- Uma vez por comando (não por linha): uma série de 40 sessões avisa uma vez só.
create function marcar_mudanca_na_agenda() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  update agenda_mudancas set mudou_em = clock_timestamp() where id;
  return null;
end;
$$;
revoke all on function marcar_mudanca_na_agenda() from public, anon, authenticated;

create trigger avisar_agenda after insert or update or delete on atendimentos
  for each statement execute function marcar_mudanca_na_agenda();
create trigger avisar_agenda after insert or update or delete on atendimento_profissionais
  for each statement execute function marcar_mudanca_na_agenda();
create trigger avisar_agenda after insert or update or delete on feriados
  for each statement execute function marcar_mudanca_na_agenda();
create trigger avisar_agenda after insert or update or delete on jornadas
  for each statement execute function marcar_mudanca_na_agenda();

-- O Realtime só transmite tabelas da publicação.
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table agenda_mudancas;
  end if;
end;
$$;
