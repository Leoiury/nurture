-- Dia zero (01/12/2026): as devolutivas de antes não contam. A contagem de cada paciente
-- (faltas, 15 atendimentos, 1 mês) começa na primeira devolutiva realizada a partir do dia
-- zero; paciente sem nenhuma ainda não gera pendência. Paciente com devolutiva marcada
-- adiante continua sem pendência. A parte das guias não muda.
--
-- O dia zero fica em parametros (uma linha só): o banco local de testes (seed.sql) usa uma
-- data antiga, porque os testes montam a agenda em relação a hoje.

create table parametros (
  unico boolean primary key default true check (unico),
  dia_zero timestamptz not null
);
insert into parametros (dia_zero) values (timestamptz '2026-12-01 00:00:00-03');
alter table parametros enable row level security;
create policy "autenticados: leem" on parametros for select to authenticated using (true);
revoke insert, update, delete on parametros from anon, authenticated;

create or replace function public.pendencias()
 RETURNS TABLE(tipo text, chave text, paciente_id uuid, paciente_nome text, profissionais uuid[], detalhe jsonb)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
  with validos as (
    select a.id, a.paciente_id, a.inicio, a.status, coalesce(t.devolutiva, false) as devolutiva
      from atendimentos a
      left join tipos_atendimento t on t.id = a.tipo_id
     where a.excluido_em is null and a.status <> 'desmarcado'
  ), por_paciente as (
    select v.paciente_id,
           max(v.inicio) filter (where v.devolutiva and v.inicio <= now() and v.inicio >= (select dia_zero from parametros)) as ultima,
           bool_or(v.devolutiva and v.inicio > now()) as marcada
      from validos v
     group by v.paciente_id
  ), base as (
    select p.id, p.nome, d.ultima,
           d.ultima as desde
      from pacientes p
      join por_paciente d on d.paciente_id = p.id
     where p.ativo and d.ultima is not null and not coalesce(d.marcada, false)
  ), contas as (
    select b.id, b.nome, b.ultima, b.desde,
           count(*) filter (where not v.devolutiva and v.inicio < now() and v.inicio >= b.desde) as atendimentos,
           count(*) filter (where v.inicio < now() and v.inicio >= now() - interval '30 days' and v.inicio > coalesce(b.ultima, '-infinity'::timestamptz)) as na_janela,
           count(*) filter (where v.status = 'faltou' and v.inicio < now() and v.inicio >= now() - interval '30 days' and v.inicio > coalesce(b.ultima, '-infinity'::timestamptz)) as faltas
      from base b
      join validos v on v.paciente_id = b.id
     group by b.id, b.nome, b.ultima, b.desde
  ), devolutivas as (
    select c.*, case when c.na_janela <= 5 then 2 else 3 end as limiar from contas c
  ), todas as (
    select 'devolutiva'::text as tipo, 'devolutiva:' || d.id as chave, d.id as paciente_id, d.nome as paciente_nome,
           array(
             select distinct ap.profissional_id
               from atendimentos a
               join atendimento_profissionais ap on ap.atendimento_id = a.id
              where a.paciente_id = d.id and a.excluido_em is null and a.status <> 'desmarcado' and a.inicio >= now() - interval '60 days'
           ) as profissionais,
           jsonb_build_object(
             'faltas', d.faltas, 'limiar', d.limiar, 'atendimentos', d.atendimentos, 'ultima', d.ultima, 'desde', d.desde,
             'motivos', to_jsonb(array_remove(array[
               case when d.faltas >= d.limiar then 'faltas' end,
               case when d.atendimentos >= 15 then 'atendimentos' end,
               case when d.atendimentos > 0 and d.desde <= now() - interval '1 month' then 'mes' end
             ], null))
           ) as detalhe
      from devolutivas d
     where d.faltas >= d.limiar or d.atendimentos >= 15 or (d.atendimentos > 0 and d.desde <= now() - interval '1 month')
    union all
    select 'guia', 'guia:' || c.id, c.paciente_id, p.nome,
           array(select cp.profissional_id from controles_de_guia_profissionais cp where cp.controle_id = c.id),
           jsonb_build_object('controle', c.id, 'total', t.total, 'usadas', u.usadas, 'agendadas', u.agendadas,
                              'restantes', t.total - u.usadas, 'plano', pl.nome)
      from controles_de_guia c
      join pacientes p on p.id = c.paciente_id
      left join planos pl on pl.id = c.plano_id
      cross join lateral (select coalesce(sum(g.quantidade), 0) as total from guias g where g.controle_id = c.id) t
      cross join lateral (
        select count(*) filter (where x.inicio < now()) as usadas,
               count(*) filter (where x.inicio >= now()) as agendadas,
               max(x.inicio) as ultima
          from atendimentos_dos_controles x
         where x.controle_id = c.id
      ) u
     where p.ativo
       and t.total - u.usadas <= 3
       and (u.agendadas > 0 or u.ultima >= now() - interval '30 days')
  )
  select * from todas
   where auth.uid() is not null
     and (not eh_profissional() or meu_profissional() = any (todas.profissionais));
$function$;
