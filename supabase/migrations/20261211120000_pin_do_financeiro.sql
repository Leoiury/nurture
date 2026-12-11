-- PIN do Financeiro: 6 números, pedidos toda vez que a direção entra na aba.
--
-- Um PIN por login (o de quem está logado de verdade, também no "ver como"), guardado só
-- como hash (bcrypt). Ao acertar, o app guarda num cookie um código de sessão (um por
-- aparelho); aqui fica só o hash dele, válido por 30 minutos sem uso (cada página do
-- financeiro renova). Ao sair da aba, o app tranca aquela sessão. Cinco erros seguidos bloqueiam por 15 minutos.
-- Esqueceu o PIN: o app confere a senha do login e apaga o PIN (chave de serviço); aí se
-- cria outro. Ninguém lê a tabela direto: só pelas funções abaixo.

create extension if not exists pgcrypto with schema extensions;

create table pins_financeiro (
  usuario_id uuid primary key references usuarios (id) on delete cascade,
  pin_hash text not null,
  erros smallint not null default 0,
  bloqueado_ate timestamptz,
  criado_em timestamptz not null default now()
);
alter table pins_financeiro enable row level security;
revoke all on pins_financeiro from anon, authenticated;
create trigger so_leitura_no_ver_como before insert or update or delete on pins_financeiro
  for each statement execute function so_leitura_no_ver_como();

create table sessoes_financeiro (
  sessao_hash text primary key,
  usuario_id uuid not null references pins_financeiro (usuario_id) on delete cascade,
  liberado_ate timestamptz not null
);
create index sessoes_financeiro_usuario on sessoes_financeiro (usuario_id);
alter table sessoes_financeiro enable row level security;
revoke all on sessoes_financeiro from anon, authenticated;
create trigger so_leitura_no_ver_como before insert or update or delete on sessoes_financeiro
  for each statement execute function so_leitura_no_ver_como();

-- Quem está logado de verdade é ADM ativo? (o PIN é do login, não do usuário visto)
create function adm_de_verdade() returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select exists (select 1 from usuarios where id = auth.uid() and perfil = 'adm' and ativo)
$$;

create function hash_da_sessao_do_financeiro(p_sessao text) returns text
language sql immutable set search_path = public, pg_temp as $$
  select encode(extensions.digest(p_sessao, 'sha256'), 'hex')
$$;

-- Já tem PIN? Está bloqueado até quando?
create function pin_financeiro_situacao(out tem_pin boolean, out bloqueado_ate timestamptz)
language sql stable security definer set search_path = public, pg_temp as $$
  select
    exists (select 1 from pins_financeiro where usuario_id = auth.uid()),
    (select p.bloqueado_ate from pins_financeiro p where p.usuario_id = auth.uid() and p.bloqueado_ate > now())
$$;

-- Primeiro PIN (ou o novo, depois do "esqueci o PIN").
create function criar_pin_financeiro(p_pin text) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if not adm_de_verdade() then
    raise exception 'Apenas a direção tem acesso ao financeiro.';
  end if;
  if p_pin is null or p_pin !~ '^[0-9]{6}$' then
    raise exception 'O PIN tem 6 números.';
  end if;
  -- O PIN é do login de verdade: vale também no "ver como".
  perform set_config('nurture.ver_como', 'on', true);
  insert into pins_financeiro (usuario_id, pin_hash)
  values (auth.uid(), extensions.crypt(p_pin, extensions.gen_salt('bf')))
  on conflict (usuario_id) do nothing;
  if not found then
    raise exception 'O PIN já foi criado.';
  end if;
end;
$$;

-- Confere o PIN e, se certo, guarda o hash da sessão. Erros contam para o bloqueio.
create function liberar_financeiro(p_pin text, p_sessao text) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  p pins_financeiro;
begin
  if not adm_de_verdade() then
    return jsonb_build_object('ok', false, 'motivo', 'sem_acesso');
  end if;
  select * into p from pins_financeiro where usuario_id = auth.uid() for update;
  if not found then
    return jsonb_build_object('ok', false, 'motivo', 'sem_pin');
  end if;
  if p.bloqueado_ate > now() then
    return jsonb_build_object('ok', false, 'motivo', 'bloqueado', 'ate', p.bloqueado_ate);
  end if;
  perform set_config('nurture.ver_como', 'on', true);
  if p_pin ~ '^[0-9]{6}$' and length(coalesce(p_sessao, '')) >= 32 and p.pin_hash = extensions.crypt(p_pin, p.pin_hash) then
    update pins_financeiro set erros = 0, bloqueado_ate = null where usuario_id = auth.uid();
    delete from sessoes_financeiro where usuario_id = auth.uid() and liberado_ate <= now();
    insert into sessoes_financeiro (sessao_hash, usuario_id, liberado_ate)
    values (hash_da_sessao_do_financeiro(p_sessao), auth.uid(), now() + interval '30 minutes');
    return jsonb_build_object('ok', true);
  end if;
  if p.erros + 1 >= 5 then
    update pins_financeiro
    set erros = 0, bloqueado_ate = now() + interval '15 minutes'
    where usuario_id = auth.uid();
    delete from sessoes_financeiro where usuario_id = auth.uid();
    return jsonb_build_object('ok', false, 'motivo', 'bloqueado', 'ate', now() + interval '15 minutes');
  end if;
  update pins_financeiro set erros = erros + 1 where usuario_id = auth.uid();
  return jsonb_build_object('ok', false, 'motivo', 'errado', 'restam', 4 - p.erros);
end;
$$;

-- A sessão do cookie ainda vale? Se vale, renova os 30 minutos.
create function financeiro_liberado(p_sessao text) returns boolean
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if p_sessao is null or not adm_de_verdade() then
    return false;
  end if;
  perform set_config('nurture.ver_como', 'on', true);
  update sessoes_financeiro
  set liberado_ate = now() + interval '30 minutes'
  where usuario_id = auth.uid() and sessao_hash = hash_da_sessao_do_financeiro(p_sessao) and liberado_ate > now();
  return found;
end;
$$;

-- Saiu da aba: tranca esta sessão (os outros aparelhos seguem como estão).
create function trancar_financeiro(p_sessao text) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  perform set_config('nurture.ver_como', 'on', true);
  delete from sessoes_financeiro where usuario_id = auth.uid() and sessao_hash = hash_da_sessao_do_financeiro(p_sessao);
end;
$$;

revoke execute on function adm_de_verdade(), hash_da_sessao_do_financeiro(text), pin_financeiro_situacao(), criar_pin_financeiro(text),
  liberar_financeiro(text, text), financeiro_liberado(text), trancar_financeiro(text) from public, anon;
revoke execute on function adm_de_verdade(), hash_da_sessao_do_financeiro(text) from authenticated;
grant execute on function pin_financeiro_situacao(), criar_pin_financeiro(text), liberar_financeiro(text, text),
  financeiro_liberado(text), trancar_financeiro(text) to authenticated;
