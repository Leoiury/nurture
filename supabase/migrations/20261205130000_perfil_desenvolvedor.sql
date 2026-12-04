-- Perfil Desenvolvedor: um ADM marcado como desenvolvedor pode "ver como" outro usuário,
-- para entender o que ele vê. O "ver como" é só leitura: as permissões passam a ser as do
-- usuário visto, mas nada é gravado. A única exceção é o registro de atendimento, que vira
-- uma proposta: o profissional é avisado e aprova (aí vale como dele) ou recusa.
-- A autoria continua sendo de quem está logado (auth.uid()).

-- 1. Quem é desenvolvedor e quem ele está vendo.
alter table usuarios add column desenvolvedor boolean not null default false;
alter table usuarios add column ver_como uuid references usuarios (id) on delete set null;

-- Só o próprio "ver como" (pela função) ou o banco direto (SQL Editor) mudam essas colunas.
create function proteger_colunas_do_desenvolvedor() returns trigger
language plpgsql set search_path = public, pg_temp as $$
begin
  if auth.uid() is null or current_setting('nurture.ver_como', true) = 'on' then
    return new;
  end if;
  if tg_op = 'INSERT' then
    if new.desenvolvedor or new.ver_como is not null then
      raise exception 'O perfil Desenvolvedor só é dado direto no banco.';
    end if;
  elsif new.desenvolvedor is distinct from old.desenvolvedor or new.ver_como is distinct from old.ver_como then
    raise exception 'O perfil Desenvolvedor só é dado direto no banco.';
  end if;
  return new;
end;
$$;

create trigger proteger_colunas_do_desenvolvedor before insert or update on usuarios
  for each row execute function proteger_colunas_do_desenvolvedor();

-- 2. Usuário efetivo: o visto, no "ver como"; senão, quem está logado.
create function usuario_efetivo() returns uuid
language sql stable security definer set search_path = public, pg_temp as $$
  select coalesce((select u.ver_como from usuarios u where u.id = auth.uid() and u.desenvolvedor and u.ativo), auth.uid())
$$;

create function vendo_como() returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select exists (select 1 from usuarios where id = auth.uid() and desenvolvedor and ativo and ver_como is not null)
$$;

revoke all on function usuario_efetivo() from public, anon;
revoke all on function vendo_como() from public, anon;
grant execute on function usuario_efetivo() to authenticated;
grant execute on function vendo_como() to authenticated;

-- As funções de permissão passam a olhar o usuário efetivo.
create or replace function eh_adm() returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select exists (select 1 from usuarios where id = usuario_efetivo() and perfil = 'adm' and ativo)
$$;

create or replace function eh_gestao() returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select exists (select 1 from usuarios where id = usuario_efetivo() and perfil in ('adm', 'limitado') and ativo)
$$;

create or replace function meu_profissional() returns uuid
language sql stable security definer set search_path = public, pg_temp as $$
  select profissional_id from usuarios where id = usuario_efetivo() and ativo
$$;

create or replace function pode_ver_clinico() returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select exists (select 1 from usuarios where id = usuario_efetivo() and ativo and perfil in ('adm', 'profissional'))
$$;

create or replace function eh_profissional() returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select exists (select 1 from usuarios where id = usuario_efetivo() and perfil = 'profissional')
$$;

-- Leituras que usavam o login direto.
alter policy "cada um lê o seu; gestão lê todos" on usuarios
  using (id = auth.uid() or id = usuario_efetivo() or eh_gestao());

alter policy "cada um: as suas" on notificacoes_lidas
  using (usuario_id = usuario_efetivo())
  with check (usuario_id = usuario_efetivo());

alter policy "quem enviou, quem atendeu ou ADM lê os arquivos" on arquivos_paciente
  using (
    pode_ver_clinico() and excluido_em is null and (
      eh_adm()
      or enviado_por = usuario_efetivo()
      or exists (select 1 from atendimento_profissionais ap where ap.atendimento_id = arquivos_paciente.atendimento_id and ap.profissional_id = meu_profissional())
      or exists (select 1 from anamneses an where an.id = arquivos_paciente.anamnese_id and an.profissional_id = meu_profissional())
    )
  );

-- 3. Só leitura: no "ver como", nenhuma tabela aceita escrita (as funções das propostas
-- e a de sair do modo ligam uma chave só dentro da transação delas).
create function so_leitura_no_ver_como() returns trigger
language plpgsql set search_path = public, pg_temp as $$
begin
  if current_setting('nurture.ver_como', true) is distinct from 'on' and vendo_como() then
    raise exception 'Modo "ver como": só leitura. Saia do modo para alterar.';
  end if;
  return null;
end;
$$;

do $$
declare
  t record;
begin
  for t in select tablename from pg_tables where schemaname = 'public' loop
    execute format(
      'create trigger so_leitura_no_ver_como before insert or update or delete on public.%I for each statement execute function so_leitura_no_ver_como()',
      t.tablename
    );
  end loop;
end;
$$;

-- Envio de arquivos e fotos também para.
alter policy "clínico envia arquivos" on storage.objects
  with check (bucket_id = 'arquivos-pacientes' and pode_ver_clinico() and not public.vendo_como());
alter policy "fotos: enviar" on storage.objects
  with check (bucket_id = 'fotos' and split_part(name, '/', 1) in ('pacientes', 'responsaveis', 'profissionais', 'usuarios') and not public.vendo_como());

-- 4. Registro de uso do "ver como" (consulta do ADM).
create table ver_como_sessoes (
  id bigint generated always as identity primary key,
  desenvolvedor_id uuid not null references usuarios (id),
  usuario_id uuid not null references usuarios (id),
  inicio timestamptz not null default now(),
  fim timestamptz
);
alter table ver_como_sessoes enable row level security;
create policy "ADM lê" on ver_como_sessoes for select to authenticated using (eh_adm() or desenvolvedor_id = auth.uid());
create trigger so_leitura_no_ver_como before insert or update or delete on ver_como_sessoes
  for each statement execute function so_leitura_no_ver_como();

create function definir_ver_como(p_usuario uuid) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  eu usuarios;
begin
  select * into eu from usuarios where id = auth.uid();
  if not found or not eu.desenvolvedor or not eu.ativo then
    raise exception 'Só o perfil Desenvolvedor usa o "ver como".';
  end if;
  if p_usuario is not null and (
    p_usuario = eu.id
    or not exists (select 1 from usuarios where id = p_usuario and ativo and not desenvolvedor)
  ) then
    raise exception 'Usuário não encontrado, inativo ou também desenvolvedor.';
  end if;

  perform set_config('nurture.ver_como', 'on', true);
  update ver_como_sessoes set fim = now() where desenvolvedor_id = eu.id and fim is null;
  if p_usuario is not null then
    insert into ver_como_sessoes (desenvolvedor_id, usuario_id) values (eu.id, p_usuario);
  end if;
  update usuarios set ver_como = p_usuario where id = eu.id;
end;
$$;

revoke all on function definir_ver_como(uuid) from public, anon;
grant execute on function definir_ver_como(uuid) to authenticated;

-- 5. Propostas de registro de atendimento.
create table registros_propostas (
  id uuid primary key default gen_random_uuid(),
  atendimento_id uuid not null references atendimentos (id) on delete cascade,
  profissional_id uuid not null references profissionais (id) on delete cascade,
  conteudo jsonb not null,
  -- Proposta para um atendimento ainda sem registro: aprovar também o marca como atendido.
  finalizar boolean not null default false,
  proposto_por uuid not null default auth.uid() references usuarios (id),
  proposto_por_nome text not null,
  situacao text not null default 'pendente' check (situacao in ('pendente', 'aprovada', 'recusada', 'desfeita')),
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now(),
  decidido_em timestamptz,
  decidido_por uuid references usuarios (id)
);
create unique index registros_propostas_uma_pendente on registros_propostas (atendimento_id, profissional_id) where situacao = 'pendente';
alter table registros_propostas enable row level security;
create policy "quem propôs e o profissional leem" on registros_propostas for select to authenticated
  using (proposto_por = auth.uid() or (pode_ver_clinico() and profissional_id = meu_profissional()));
create trigger so_leitura_no_ver_como before insert or update or delete on registros_propostas
  for each statement execute function so_leitura_no_ver_como();

-- A versão aprovada guarda de qual proposta veio.
alter table registros_versoes add column proposta_id uuid references registros_propostas (id);

create function propor_registro(p_atendimento uuid, p_conteudo jsonb, p_finalizar boolean) returns uuid
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_id uuid;
  v_nome text;
begin
  if not vendo_como() then
    raise exception 'Propostas de registro só no modo "ver como".';
  end if;
  if not pode_ver_clinico() then
    raise exception 'Sem permissão.';
  end if;
  perform garantir_meus_atendimentos(p_atendimento, 'este');
  if jsonb_typeof(p_conteudo) <> 'object' then
    raise exception 'Conteúdo inválido.';
  end if;
  select nome into v_nome from usuarios where id = auth.uid();

  perform set_config('nurture.ver_como', 'on', true);
  update registros_propostas
     set conteudo = p_conteudo, finalizar = p_finalizar, proposto_por = auth.uid(), proposto_por_nome = v_nome, atualizado_em = now()
   where atendimento_id = p_atendimento and profissional_id = meu_profissional() and situacao = 'pendente'
  returning id into v_id;
  if v_id is null then
    insert into registros_propostas (atendimento_id, profissional_id, conteudo, finalizar, proposto_por_nome)
    values (p_atendimento, meu_profissional(), p_conteudo, p_finalizar, v_nome)
    returning id into v_id;
  end if;
  return v_id;
end;
$$;

-- Quem propôs desfaz a própria proposta pendente, sem efeito no registro.
create function desfazer_proposta(p_id uuid) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  perform set_config('nurture.ver_como', 'on', true);
  update registros_propostas set situacao = 'desfeita', decidido_em = now(), decidido_por = auth.uid()
   where id = p_id and proposto_por = auth.uid() and situacao = 'pendente';
  if not found then
    raise exception 'Proposta não encontrada ou já decidida.';
  end if;
end;
$$;

-- O profissional do atendimento aprova (vira uma versão do registro dele) ou recusa.
create function decidir_proposta(p_id uuid, p_aprovar boolean) returns integer
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  p registros_propostas;
  atual registros_atendimento;
  nova integer := 0;
begin
  if vendo_como() then
    raise exception 'No modo "ver como" não se decide propostas.';
  end if;
  select * into p from registros_propostas where id = p_id for update;
  if not found or p.situacao <> 'pendente' then
    raise exception 'Proposta não encontrada ou já decidida.';
  end if;
  if not pode_ver_clinico() or p.profissional_id is distinct from meu_profissional() then
    raise exception 'Só o profissional do atendimento decide a proposta.';
  end if;

  if p_aprovar then
    if not exists (select 1 from atendimentos where id = p.atendimento_id and excluido_em is null) then
      raise exception 'Atendimento não encontrado.';
    end if;
    insert into registros_atendimento (atendimento_id, profissional_id)
    values (p.atendimento_id, p.profissional_id)
    on conflict (atendimento_id, profissional_id) do update set atualizado_em = now()
    returning * into atual;
    if exists (select 1 from registros_rascunhos where registro_id = atual.id) then
      raise exception 'Você tem um texto em andamento neste atendimento. Salve-o ou recomece antes de aprovar.';
    end if;
    nova := atual.versao + 1;
    insert into registros_versoes (registro_id, versao, conteudo, proposta_id) values (atual.id, nova, p.conteudo, p.id);
    update registros_atendimento set conteudo = p.conteudo, versao = nova, salvo_em = now() where id = atual.id;
    if p.finalizar then
      update atendimentos set status = 'atendido', motivo_desmarcacao = null where id = p.atendimento_id and status <> 'atendido';
    end if;
  end if;

  update registros_propostas
     set situacao = case when p_aprovar then 'aprovada' else 'recusada' end, decidido_em = now(), decidido_por = auth.uid()
   where id = p_id;
  return nova;
end;
$$;

revoke all on function propor_registro(uuid, jsonb, boolean) from public, anon;
revoke all on function desfazer_proposta(uuid) from public, anon;
revoke all on function decidir_proposta(uuid, boolean) from public, anon;
grant execute on function propor_registro(uuid, jsonb, boolean) to authenticated;
grant execute on function desfazer_proposta(uuid) to authenticated;
grant execute on function decidir_proposta(uuid, boolean) to authenticated;
