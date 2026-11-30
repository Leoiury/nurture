-- Excluir e desmarcar sem depender da série (o "relacionar" saiu): além de "só este",
--   • mesmo_horario: todos do paciente no mesmo dia da semana e horário;
--   • proximos_do_paciente: este e todos os próximos do paciente, em qualquer horário.
-- Os dois só pegam atendimentos de agora em diante (o passado tem registro, guia e
-- cobrança), com o mesmo profissional, e pulam os já desmarcados. O próprio atendimento
-- escolhido entra sempre. "seguintes" e "todos" (da série) continuam para a edição.

alter type alcance_serie add value if not exists 'mesmo_horario';
alter type alcance_serie add value if not exists 'proximos_do_paciente';

-- Os valores novos são comparados como texto: um valor de enum acabado de criar não pode
-- ser usado como literal na mesma transação.
create or replace function atendimentos_do_alcance(p_id uuid, p_alcance alcance_serie) returns setof uuid
language sql stable security invoker set search_path = public, pg_temp as $$
  select a.id
  from atendimentos a
  join atendimentos base on base.id = p_id
  where a.excluido_em is null
    and (
      a.id = base.id
      or (
        p_alcance::text in ('seguintes', 'todos')
        and base.recorrencia_id is not null
        and a.recorrencia_id = base.recorrencia_id
        and (p_alcance::text = 'todos' or a.inicio >= base.inicio)
      )
      or (
        p_alcance::text in ('mesmo_horario', 'proximos_do_paciente')
        and a.paciente_id = base.paciente_id
        and a.inicio >= now()
        and a.status <> 'desmarcado'
        and exists (
          select 1
            from atendimento_profissionais ap
            join atendimento_profissionais bp on bp.profissional_id = ap.profissional_id
           where ap.atendimento_id = a.id and bp.atendimento_id = base.id
        )
        and (
          (p_alcance::text = 'proximos_do_paciente' and a.inicio >= base.inicio)
          or (
            p_alcance::text = 'mesmo_horario'
            and extract(isodow from a.inicio at time zone 'America/Sao_Paulo') = extract(isodow from base.inicio at time zone 'America/Sao_Paulo')
            and (a.inicio at time zone 'America/Sao_Paulo')::time = (base.inicio at time zone 'America/Sao_Paulo')::time
          )
        )
      )
    )
$$;

-- Prévia para a tela: quais atendimentos a ação vai atingir (datas, sem valores).
create function previa_do_alcance(p_id uuid, p_alcance alcance_serie)
returns table (id uuid, inicio timestamptz, status status_atendimento)
language sql stable security definer set search_path = public, pg_temp as $$
  select a.id, a.inicio, a.status
    from atendimentos a
   where auth.uid() is not null
     and a.id in (select atendimentos_do_alcance(p_id, p_alcance))
   order by a.inicio;
$$;

revoke all on function previa_do_alcance(uuid, alcance_serie) from public, anon;
grant execute on function previa_do_alcance(uuid, alcance_serie) to authenticated;

-- Editar com os alcances novos. "mesmo_horario": como na série, todos andam o mesmo número
-- de dias e passam para o novo horário. "proximos_do_paciente" (horários variados): paciente,
-- plano, tipo, valor e profissionais mudam em todos, mas data, horário e duração só no
-- próprio atendimento (uma quarta às 9h não vira quinta às 15h).
create or replace function editar_atendimentos(
  p_id uuid,
  p_alcance alcance_serie,
  p_paciente_id uuid,
  p_profissionais uuid[],
  p_data date,
  p_hora time,
  p_duracao_min integer,
  p_plano_id uuid default null,
  p_tipo_id uuid default null,
  p_valor numeric default null,
  -- true: o valor muda só em p_id; o resto mantém o seu.
  p_valor_so_neste boolean default false
) returns integer
language plpgsql security invoker set search_path = public, pg_temp as $$
declare
  base atendimentos;
  deslocamento integer;
  alvo uuid;
  novo_inicio timestamptz;
  muda_horario boolean;
  quantidade integer := 0;
begin
  if coalesce(cardinality(p_profissionais), 0) = 0 then
    raise exception 'Informe ao menos um profissional.';
  end if;
  if p_duracao_min is null or p_duracao_min <= 0 then
    raise exception 'Duração inválida.';
  end if;

  select * into base from atendimentos where id = p_id and excluido_em is null;
  if not found then
    raise exception 'Atendimento não encontrado.';
  end if;

  deslocamento := p_data - (base.inicio at time zone 'America/Sao_Paulo')::date;

  for alvo in select atendimentos_do_alcance(p_id, p_alcance) loop
    muda_horario := p_alcance::text <> 'proximos_do_paciente' or alvo = p_id;
    select (((a.inicio at time zone 'America/Sao_Paulo')::date + deslocamento) + p_hora) at time zone 'America/Sao_Paulo'
      into novo_inicio
    from atendimentos a where a.id = alvo;

    update atendimentos
       set paciente_id = p_paciente_id,
           plano_id = p_plano_id,
           tipo_id = p_tipo_id,
           valor = case when p_valor_so_neste and alvo <> p_id then valor else p_valor end,
           inicio = case when muda_horario then novo_inicio else inicio end,
           fim = case when muda_horario then novo_inicio + make_interval(mins => p_duracao_min) else fim end
     where id = alvo;

    delete from atendimento_profissionais
     where atendimento_id = alvo and profissional_id <> all (p_profissionais);
    insert into atendimento_profissionais (atendimento_id, profissional_id)
    select alvo, p from unnest(p_profissionais) as p
    on conflict do nothing;

    quantidade := quantidade + 1;
  end loop;

  return quantidade;
end;
$$;
