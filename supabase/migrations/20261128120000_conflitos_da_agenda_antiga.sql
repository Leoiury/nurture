-- Conflitos com a agenda antiga (importada do sistema anterior até setembro): um atendimento
-- importado e um marcado no app ocupando o mesmo profissional ao mesmo tempo. Substitui a
-- linha vermelha da agenda.
--
-- 1. Mesmo paciente nos dois: é a mesma sessão lançada duas vezes. Fica o atendimento com a
--    ação mais recente de uma pessoa no app (o do app, sem alteração, conta pela criação); o
--    outro é excluído (exclusão lógica, com o motivo).
-- 2. Pacientes diferentes: o profissional (só os dele) ou a recepção/ADM revisa: os dois vêm
--    nesse horário, ou só um deles vem (o outro é excluído).

-- 1. Duplicados do mesmo paciente --------------------------------------------------------------

with pares as (
  select i.id as importado, a.id as app,
         (select max(h.alterado_em) from atendimentos_alteracoes h where h.atendimento_id = i.id and h.alterado_por is not null) as ultima_importado,
         coalesce((select max(h.alterado_em) from atendimentos_alteracoes h where h.atendimento_id = a.id and h.alterado_por is not null), a.criado_em) as ultima_app
    from atendimentos i
    join atendimentos a on a.paciente_id = i.paciente_id
   where i.id_legado is not null and a.id_legado is null
     and i.excluido_em is null and a.excluido_em is null
     and i.status <> 'desmarcado' and a.status <> 'desmarcado'
     and i.inicio < a.fim and a.inicio < i.fim
     and exists (
       select 1 from atendimento_profissionais pi
         join atendimento_profissionais pa on pa.profissional_id = pi.profissional_id
        where pi.atendimento_id = i.id and pa.atendimento_id = a.id
     )
)
update atendimentos
   set excluido_em = now(),
       motivo_exclusao = 'Duplicado da agenda antiga: prevaleceu a alteração mais recente no app'
 where excluido_em is null
   and id in (select case when ultima_importado is not null and ultima_importado > ultima_app then app else importado end from pares);

-- 2. Revisão dos demais ------------------------------------------------------------------------

-- Pares que alguém confirmou: os dois vêm nesse horário.
create table conflitos_mantidos (
  importado_id uuid not null references atendimentos on delete cascade,
  app_id uuid not null references atendimentos on delete cascade,
  decidido_por uuid default auth.uid() references usuarios on delete set null,
  decidido_em timestamptz not null default now(),
  primary key (importado_id, app_id)
);

alter table conflitos_mantidos enable row level security;
create policy "autenticados leem" on conflitos_mantidos
  for select to authenticated using (true);

-- Os conflitos em aberto. O profissional só vê os dele; a recepção e o ADM, todos.
create function conflitos_da_agenda_antiga()
returns table (
  importado_id uuid, app_id uuid, profissional_id uuid, profissional_nome text,
  importado_paciente text, app_paciente text,
  importado_inicio timestamptz, importado_fim timestamptz, app_inicio timestamptz, app_fim timestamptz
)
language sql stable security definer set search_path = public, pg_temp as $$
  select i.id, a.id, pi.profissional_id, pr.nome,
         coalesce(paciente_i.nome, 'Sem paciente'), coalesce(paciente_a.nome, 'Sem paciente'),
         i.inicio, i.fim, a.inicio, a.fim
    from atendimentos i
    join atendimento_profissionais pi on pi.atendimento_id = i.id
    join atendimento_profissionais pa on pa.profissional_id = pi.profissional_id and pa.atendimento_id <> i.id
    join atendimentos a on a.id = pa.atendimento_id
    join profissionais pr on pr.id = pi.profissional_id
    left join pacientes paciente_i on paciente_i.id = i.paciente_id
    left join pacientes paciente_a on paciente_a.id = a.paciente_id
   where auth.uid() is not null
     and (not eh_profissional() or pi.profissional_id = meu_profissional())
     and i.id_legado is not null and a.id_legado is null
     and i.excluido_em is null and a.excluido_em is null
     and i.status <> 'desmarcado' and a.status <> 'desmarcado'
     and a.inicio < i.fim and i.inicio < a.fim
     and not exists (select 1 from conflitos_mantidos m where m.importado_id = i.id and m.app_id = a.id)
   order by i.inicio, pr.nome;
$$;

-- p_manter: 'ambos' (os dois vêm), 'importado' ou 'app' (o outro é excluído).
create function resolver_conflito_da_agenda_antiga(p_importado uuid, p_app uuid, p_manter text) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  par record;
  sai uuid;
  motivo text;
begin
  -- A mesma consulta da lista: quem não vê o conflito (de outro profissional) não resolve.
  select * into par from conflitos_da_agenda_antiga() c where c.importado_id = p_importado and c.app_id = p_app;
  if not found then
    raise exception 'Este conflito já foi resolvido.';
  end if;
  if p_manter = 'ambos' then
    insert into conflitos_mantidos (importado_id, app_id) values (p_importado, p_app) on conflict do nothing;
    return;
  end if;
  if p_manter not in ('importado', 'app') then
    raise exception 'Opção inválida.';
  end if;

  sai := case when p_manter = 'importado' then p_app else p_importado end;
  motivo := 'Conflito com a agenda antiga: neste horário vem ' || case when p_manter = 'importado' then par.importado_paciente else par.app_paciente end;
  update atendimentos
     set excluido_em = now(), excluido_por = auth.uid(), motivo_exclusao = motivo
   where id = sai and excluido_em is null;
  -- Exclusão feita pelo profissional: a recepção e o ADM recebem o aviso, como nas outras.
  if eh_profissional() then
    perform notificar_exclusao(array[sai], motivo, 'exclusao');
  end if;
end;
$$;

revoke all on function conflitos_da_agenda_antiga() from public, anon;
grant execute on function conflitos_da_agenda_antiga() to authenticated;
revoke all on function resolver_conflito_da_agenda_antiga(uuid, uuid, text) from public, anon;
grant execute on function resolver_conflito_da_agenda_antiga(uuid, uuid, text) to authenticated;
