-- Recepção (perfil limitado) com tudo do ADM, menos o financeiro (decidido em 2026-11-29):
--   • não vê valores: nem dos atendimentos, nem dos planos. Como o profissional, lê pelas
--     views sem valor (atendimentos_equipe, planos_equipe) e altera a agenda pelas funções
--     que calculam o valor pelo plano no banco, mas sem a restrição de "só os seus";
--   • ganha as configurações e os cadastros que eram só do ADM (profissionais, escalas,
--     tipos, feriados, datas, planejamento, convites). Planos (com os valores), importação
--     e financeiro continuam só do ADM;
--   • usuários: a recepção cuida dos logins de profissional e de recepção, nunca de ADM
--     (conferido no servidor, que usa a chave de serviço).

-- 1. Valores só para o ADM ------------------------------------------------------------

drop policy "equipe: acesso total" on atendimentos;
create policy "adm: acesso total" on atendimentos for all to authenticated using (eh_adm()) with check (eh_adm());

drop policy "equipe: leem" on atendimentos_alteracoes;
create policy "adm: leem" on atendimentos_alteracoes for select to authenticated using (eh_adm());

drop policy "autenticados: leem" on atendimentos_observacoes;
create policy "autenticados: leem" on atendimentos_observacoes
  for select to authenticated using (eh_adm() or not (automatica and texto like 'Valor alterado%'));

drop policy "equipe: leem" on planos;
create policy "adm: leem" on planos for select to authenticated using (eh_adm());

-- 2. Agenda pela recepção: as funções "sem valor" do profissional valem para a gestão em
--    qualquer atendimento (o profissional continua restrito aos dele; o registro clínico
--    continua só de quem atende).

-- Ações de agenda (não o registro clínico, que continua só de quem atende): a gestão
-- altera qualquer atendimento; o profissional, só os dele.
create function garantir_alteracao_na_agenda(p_id uuid, p_alcance alcance_serie) returns void
language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  if eh_gestao() then
    if not exists (select 1 from atendimentos where id = p_id and excluido_em is null) then
      raise exception 'Atendimento não encontrado.';
    end if;
    return;
  end if;
  perform garantir_meus_atendimentos(p_id, p_alcance);
end;
$$;
revoke all on function garantir_alteracao_na_agenda(uuid, alcance_serie) from public, anon;

create or replace function profissional_alterar_status(p_id uuid, p_status status_atendimento) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  perform garantir_alteracao_na_agenda(p_id, 'este');
  if p_status = 'desmarcado' then
    raise exception 'Para desmarcar, informe o motivo.';
  end if;
  update atendimentos set status = p_status, motivo_desmarcacao = null where id = p_id;
end;
$$;

create or replace function profissional_desmarcar_atendimentos(p_id uuid, p_alcance alcance_serie, p_motivo text) returns integer
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  perform garantir_alteracao_na_agenda(p_id, p_alcance);
  return desmarcar_atendimentos(p_id, p_alcance, p_motivo);
end;
$$;

create or replace function profissional_criar_atendimentos(
  p_paciente_id uuid,
  p_profissionais uuid[],
  p_inicios timestamptz[],
  p_duracao_min integer,
  p_status status_atendimento default 'marcado',
  p_plano_id uuid default null,
  p_tipo_id uuid default null,
  p_observacao text default null,
  p_frequencia frequencia_recorrencia default null,
  p_data_fim date default null,
  p_sessoes integer default null
) returns setof uuid
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if not eh_gestao() and (meu_profissional() is null or not meu_profissional() = any (p_profissionais)) then
    raise exception 'Você só pode marcar atendimentos dos quais participa.';
  end if;
  if p_status = 'desmarcado' then
    raise exception 'Status inválido.';
  end if;
  return query select criar_atendimentos(
    p_paciente_id => p_paciente_id,
    p_profissionais => p_profissionais,
    p_inicios => p_inicios,
    p_duracao_min => p_duracao_min,
    p_status => p_status,
    p_plano_id => p_plano_id,
    p_tipo_id => p_tipo_id,
    p_valor => valor_do_plano(p_plano_id, (select area from tipos_atendimento where id = p_tipo_id)),
    p_observacao => p_observacao,
    p_frequencia => p_frequencia,
    p_data_fim => p_data_fim,
    p_sessoes => p_sessoes
  );
end;
$$;

create or replace function profissional_editar_atendimentos(
  p_id uuid,
  p_alcance alcance_serie,
  p_paciente_id uuid,
  p_profissionais uuid[],
  p_data date,
  p_hora time,
  p_duracao_min integer,
  p_plano_id uuid default null,
  p_tipo_id uuid default null
) returns integer
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  base atendimentos;
  muda_cobranca boolean;
begin
  perform garantir_alteracao_na_agenda(p_id, p_alcance);
  if not eh_gestao() and not meu_profissional() = any (p_profissionais) then
    raise exception 'Você precisa continuar neste atendimento.';
  end if;
  select * into base from atendimentos where id = p_id;
  muda_cobranca := p_plano_id is distinct from base.plano_id or p_tipo_id is distinct from base.tipo_id;
  return editar_atendimentos(
    p_id => p_id,
    p_alcance => p_alcance,
    p_paciente_id => p_paciente_id,
    p_profissionais => p_profissionais,
    p_data => p_data,
    p_hora => p_hora,
    p_duracao_min => p_duracao_min,
    p_plano_id => p_plano_id,
    p_tipo_id => p_tipo_id,
    p_valor => case when muda_cobranca then valor_do_plano(p_plano_id, (select area from tipos_atendimento where id = p_tipo_id)) else base.valor end,
    p_valor_so_neste => not muda_cobranca
  );
end;
$$;

-- A recepção também move entre profissionais (o profissional só move o horário).
create or replace function profissional_mover_atendimento(p_id uuid, p_inicio timestamptz, p_de_profissional uuid default null, p_para_profissional uuid default null)
returns void
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  perform garantir_alteracao_na_agenda(p_id, 'este');
  if eh_gestao() then
    perform mover_atendimento(p_id, p_inicio, p_de_profissional, p_para_profissional);
  else
    perform mover_atendimento(p_id, p_inicio);
  end if;
end;
$$;
drop function if exists profissional_mover_atendimento(uuid, timestamptz);
revoke all on function profissional_mover_atendimento(uuid, timestamptz, uuid, uuid) from public, anon;
grant execute on function profissional_mover_atendimento(uuid, timestamptz, uuid, uuid) to authenticated;

create or replace function profissional_criar_em_lote(p_itens jsonb) returns integer
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  a jsonb;
  tipo uuid;
  plano uuid;
  quantidade integer := 0;
begin
  if jsonb_typeof(p_itens) <> 'array' or jsonb_array_length(p_itens) < 2 then
    raise exception 'Informe ao menos dois atendimentos.';
  end if;
  if not eh_gestao() and (meu_profissional() is null or not exists (
    select 1 from jsonb_array_elements(p_itens) i, jsonb_array_elements_text(i -> 'p_profissionais') x where x::uuid = meu_profissional()
  )) then
    raise exception 'Você só pode marcar atendimentos dos quais participa.';
  end if;

  for a in select * from jsonb_array_elements(p_itens) loop
    if coalesce(a ->> 'p_status', 'marcado') = 'desmarcado' then
      raise exception 'Status inválido.';
    end if;
    tipo := (a ->> 'p_tipo_id')::uuid;
    plano := (a ->> 'p_plano_id')::uuid;
    select quantidade + count(*) into quantidade
    from criar_atendimentos(
      p_paciente_id => (a ->> 'p_paciente_id')::uuid,
      p_profissionais => array(select x::uuid from jsonb_array_elements_text(a -> 'p_profissionais') as x),
      p_inicios => array(select x::timestamptz from jsonb_array_elements_text(a -> 'p_inicios') as x),
      p_duracao_min => (a ->> 'p_duracao_min')::integer,
      p_status => coalesce(a ->> 'p_status', 'marcado')::status_atendimento,
      p_plano_id => plano,
      p_tipo_id => tipo,
      p_valor => valor_do_plano(plano, (select area from tipos_atendimento where id = tipo)),
      p_observacao => a ->> 'p_observacao',
      p_frequencia => (a ->> 'p_frequencia')::frequencia_recorrencia,
      p_data_fim => (a ->> 'p_data_fim')::date,
      p_sessoes => (a ->> 'p_sessoes')::integer
    );
  end loop;
  return quantidade;
end;
$$;

-- Exclusão pela gestão: sem aviso (o aviso é para a recepção e o ADM saberem do profissional).
create or replace function profissional_excluir_atendimentos(p_id uuid, p_alcance alcance_serie, p_motivo text) returns integer
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  alvos uuid[];
begin
  perform garantir_alteracao_na_agenda(p_id, p_alcance);
  if length(trim(coalesce(p_motivo, ''))) = 0 then
    raise exception 'Informe o motivo da exclusão.';
  end if;
  alvos := array(select atendimentos_do_alcance(p_id, p_alcance));
  update atendimentos
     set excluido_em = now(), excluido_por = auth.uid(), motivo_exclusao = trim(p_motivo)
   where id = any (alvos);
  if not eh_gestao() then
    perform notificar_exclusao(alvos, trim(p_motivo), 'exclusao');
  end if;
  return cardinality(alvos);
end;
$$;

-- 3. Funções da gestão que mexem em atendimentos: passam a rodar como o dono, com a
--    conferência explícita (antes, a política da tabela fazia esse papel).

create or replace function atendimentos_ativos_no_periodo(p_inicio date, p_fim date) returns setof uuid
language sql stable security definer set search_path = public, pg_temp as $$
  select id from atendimentos
  where eh_gestao()
    and excluido_em is null
    and status in ('marcado', 'confirmado')
    and (inicio at time zone 'America/Sao_Paulo')::date between p_inicio and p_fim
$$;

create or replace function desmarcar_periodo(p_inicio date, p_fim date, p_motivo text) returns integer
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  quantidade integer;
begin
  if not eh_gestao() then
    raise exception 'Sem permissão.';
  end if;
  if length(trim(coalesce(p_motivo, ''))) = 0 then
    raise exception 'Informe o motivo da desmarcação.';
  end if;
  update atendimentos
     set status = 'desmarcado', motivo_desmarcacao = trim(p_motivo)
   where id in (select atendimentos_ativos_no_periodo(p_inicio, p_fim));
  get diagnostics quantidade = row_count;
  return quantidade;
end;
$$;

create or replace function excluir_futuros_do_paciente(p_paciente uuid, p_profissionais uuid[], p_motivo text) returns integer
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  quantidade integer;
begin
  if not eh_gestao() then
    raise exception 'Sem permissão.';
  end if;
  if length(trim(coalesce(p_motivo, ''))) = 0 then
    raise exception 'Informe o motivo da exclusão.';
  end if;
  update atendimentos a
     set excluido_em = now(), excluido_por = auth.uid(), motivo_exclusao = trim(p_motivo)
   where a.paciente_id = p_paciente
     and a.inicio >= now()
     and a.excluido_em is null
     and (p_profissionais is null or exists (
       select 1 from atendimento_profissionais ap where ap.atendimento_id = a.id and ap.profissional_id = any (p_profissionais)
     ));
  get diagnostics quantidade = row_count;
  return quantidade;
end;
$$;

create or replace function mudar_plano_dos_futuros(p_paciente uuid, p_plano uuid, p_ignorar uuid default null) returns integer
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  quantidade integer;
begin
  if not eh_gestao() then
    raise exception 'Sem permissão.';
  end if;
  perform set_config('nurture.origem', 'mudança de plano do paciente', true);

  update atendimentos a
     set plano_id = p_plano,
         valor = valor_do_plano(p_plano, (select area from tipos_atendimento where id = a.tipo_id))
   where a.paciente_id = p_paciente
     and a.excluido_em is null
     and a.status <> 'desmarcado'
     and a.inicio >= now()
     and a.id is distinct from p_ignorar
     and a.plano_id is distinct from p_plano;
  get diagnostics quantidade = row_count;

  perform set_config('nurture.origem', '', true);
  return quantidade;
end;
$$;

-- Planejamento: a recepção também aplica. Sem valores: o valor vem do plano (como na
-- agenda), e o ajuste de valores do paciente continua só do ADM.
create or replace function aplicar_planejamento(p_operacoes jsonb) returns integer
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  op jsonb;
  a jsonb;
  chave text;
  quantidade integer := 0;
  lista uuid[];
  adm boolean := eh_adm();
  base atendimentos;
  muda_cobranca boolean;
begin
  if not eh_gestao() then
    raise exception 'Apenas a recepção e a direção aplicam o planejamento.';
  end if;
  if jsonb_typeof(p_operacoes) <> 'array' then
    raise exception 'Operações inválidas.';
  end if;

  for op in select value from jsonb_array_elements(p_operacoes) loop
    a := op -> 'args';
    chave := coalesce(op ->> 'chave', '?');

    -- Operações sobre um atendimento existente conferem como ele estava.
    if op -> 'esperado' is not null and not planejamento_confere((a ->> 'p_id')::uuid, op -> 'esperado') then
      raise exception 'CONFLITO %', chave;
    end if;

    begin
      case op ->> 'tipo'
        when 'criar' then
          lista := array(select x::uuid from jsonb_array_elements_text(a -> 'p_profissionais') as x);
          perform criar_atendimentos(
            p_paciente_id => (a ->> 'p_paciente_id')::uuid,
            p_profissionais => lista,
            p_inicios => array(select x::timestamptz from jsonb_array_elements_text(a -> 'p_inicios') as x),
            p_duracao_min => (a ->> 'p_duracao_min')::integer,
            p_status => coalesce(a ->> 'p_status', 'marcado')::status_atendimento,
            p_plano_id => (a ->> 'p_plano_id')::uuid,
            p_tipo_id => (a ->> 'p_tipo_id')::uuid,
            p_valor => case
              when adm then (a ->> 'p_valor')::numeric
              else valor_do_plano((a ->> 'p_plano_id')::uuid, (select area from tipos_atendimento where id = (a ->> 'p_tipo_id')::uuid))
            end,
            p_observacao => a ->> 'p_observacao',
            p_frequencia => (a ->> 'p_frequencia')::frequencia_recorrencia,
            p_data_fim => (a ->> 'p_data_fim')::date,
            p_sessoes => (a ->> 'p_sessoes')::integer
          );
        when 'editar' then
          lista := array(select x::uuid from jsonb_array_elements_text(a -> 'p_profissionais') as x);
          select * into base from atendimentos where id = (a ->> 'p_id')::uuid;
          muda_cobranca := (a ->> 'p_plano_id')::uuid is distinct from base.plano_id or (a ->> 'p_tipo_id')::uuid is distinct from base.tipo_id;
          perform editar_atendimentos(
            p_id => (a ->> 'p_id')::uuid,
            p_alcance => (a ->> 'p_alcance')::alcance_serie,
            p_paciente_id => (a ->> 'p_paciente_id')::uuid,
            p_profissionais => lista,
            p_data => (a ->> 'p_data')::date,
            p_hora => (a ->> 'p_hora')::time,
            p_duracao_min => (a ->> 'p_duracao_min')::integer,
            p_plano_id => (a ->> 'p_plano_id')::uuid,
            p_tipo_id => (a ->> 'p_tipo_id')::uuid,
            p_valor => case
              when adm then (a ->> 'p_valor')::numeric
              when muda_cobranca then valor_do_plano((a ->> 'p_plano_id')::uuid, (select area from tipos_atendimento where id = (a ->> 'p_tipo_id')::uuid))
              else base.valor
            end,
            p_valor_so_neste => case when adm then coalesce((a ->> 'p_valor_so_neste')::boolean, false) else not muda_cobranca end
          );
        when 'mover' then
          perform mover_atendimento(
            p_id => (a ->> 'p_id')::uuid,
            p_inicio => (a ->> 'p_inicio')::timestamptz,
            p_de_profissional => (a ->> 'p_de_profissional')::uuid,
            p_para_profissional => (a ->> 'p_para_profissional')::uuid
          );
        when 'desmarcar' then
          perform desmarcar_atendimentos((a ->> 'p_id')::uuid, (a ->> 'p_alcance')::alcance_serie, a ->> 'p_motivo');
        when 'excluir' then
          perform excluir_atendimentos((a ->> 'p_id')::uuid, (a ->> 'p_alcance')::alcance_serie, a ->> 'p_motivo');
        when 'plano_padrao' then
          update pacientes set plano_id = (a ->> 'p_plano')::uuid where id = (a ->> 'p_paciente')::uuid;
        when 'plano_futuros' then
          perform mudar_plano_dos_futuros((a ->> 'p_paciente')::uuid, (a ->> 'p_plano')::uuid, (a ->> 'p_ignorar')::uuid);
        when 'valores_paciente' then
          if not adm then
            raise exception 'Ajuste de valores: só a direção.';
          end if;
          perform ajustar_valores_do_paciente(
            (a ->> 'p_paciente')::uuid, a ->> 'p_area', (a ->> 'p_tipo')::uuid, (a ->> 'p_valor')::numeric,
            a ->> 'p_escopo', (a ->> 'p_ignorar')::uuid
          );
        else
          raise exception 'Operação desconhecida: %', op ->> 'tipo';
      end case;
    exception when others then
      raise exception 'ERRO %: %', chave, sqlerrm;
    end;

    quantidade := quantidade + 1;
  end loop;

  delete from planejamento where unico;
  return quantidade;
end;
$$;

-- 4. Cadastros e configurações: da gestão (eram só do ADM) ------------------------------

do $$
declare
  t text;
begin
  foreach t in array array['feriados', 'jornadas', 'profissionais', 'tipos_atendimento', 'tipos_atendimento_profissionais', 'datas_comemorativas'] loop
    execute format('drop policy "adm: altera" on %I', t);
    execute format('create policy "gestão: altera" on %I for all to authenticated using (eh_gestao()) with check (eh_gestao())', t);
  end loop;
end;
$$;

drop policy "adm: acesso total" on planejamento;
create policy "gestão: acesso total" on planejamento for all to authenticated using (eh_gestao()) with check (eh_gestao());

drop policy "ADMs leem" on convites;
create policy "gestão lê" on convites for select to authenticated using (eh_gestao());

-- Usuários: a gestão lê todos; altera só quem não é ADM, e não promove ninguém a ADM.
drop policy "cada um lê o seu; adm lê todos" on usuarios;
create policy "cada um lê o seu; gestão lê todos" on usuarios for select to authenticated using (id = auth.uid() or eh_gestao());
drop policy "adm altera" on usuarios;
create policy "adm altera; recepção, quem não é ADM" on usuarios for update to authenticated
  using (eh_adm() or (eh_gestao() and perfil <> 'adm'))
  with check (eh_adm() or (eh_gestao() and perfil <> 'adm'));
