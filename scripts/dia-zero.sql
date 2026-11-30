-- Dia zero (01/12/2026). Uso: no SQL Editor do Supabase (projeto nurture), depois do
-- backup do dia e das migrations. Roda numa transação só.
--
-- 1. Atendimentos de antes do dia zero que ficaram como "marcado" (ninguém lançou se
--    foram realizados) passam a desmarcado. Desmarcado não gasta guia nem entra no
--    financeiro. Cada um ganha a observação automática "Status: marcado → desmarcado
--    (Dia zero: …)" e a linha no histórico de alterações.
--    Para desfazer só esta parte: scripts/dia-zero-desfazer.sql.
-- 2. Guias zeradas: todos os controles de guia (com as guias e os profissionais) são
--    apagados; a recepção cadastra as próximas, e cada uma conta a partir do seu marco
--    zero. Esta parte só volta pelo backup.
-- (As devolutivas de antes do dia zero já não contam: migration 20261201120000.)
--
-- O resultado mostra quantos atendimentos mudaram por mês e quantas guias saíram.

begin;

create temporary table resumo_do_dia_zero (item text, quantidade bigint) on commit drop;

with desmarcados as (
  update atendimentos
     set status = 'desmarcado',
         motivo_desmarcacao = 'Dia zero: não lançado até 30/11/2026'
   where excluido_em is null
     and status = 'marcado'
     and inicio < timestamptz '2026-12-01 00:00:00-03'
  returning inicio
)
insert into resumo_do_dia_zero
select 'desmarcados em ' || to_char(inicio at time zone 'America/Sao_Paulo', 'YYYY-MM'), count(*)
  from desmarcados
 group by 1;

insert into resumo_do_dia_zero select 'guias apagadas', count(*) from guias;
insert into resumo_do_dia_zero select 'controles de guia apagados', count(*) from controles_de_guia;
-- Em cascata: guias e controles_de_guia_profissionais.
delete from controles_de_guia;

select * from resumo_do_dia_zero order by item;

commit;
