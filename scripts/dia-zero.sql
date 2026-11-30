-- Dia zero (01/12/2026): os atendimentos de antes dele que ficaram como "marcado"
-- (ninguém lançou se foram realizados) passam a desmarcado. Desmarcado não gasta guia
-- nem entra no financeiro. Cada um ganha a observação automática
-- "Status: marcado → desmarcado (Dia zero: …)" e a linha no histórico de alterações.
--
-- Uso: no SQL Editor do Supabase (projeto nurture), depois do backup do dia e das
-- migrations. Roda numa transação só e mostra quantos atendimentos mudaram por mês.
-- Para desfazer: scripts/dia-zero-desfazer.sql (acha os atendimentos pelo motivo).

begin;

with desmarcados as (
  update atendimentos
     set status = 'desmarcado',
         motivo_desmarcacao = 'Dia zero: não lançado até 30/11/2026'
   where excluido_em is null
     and status = 'marcado'
     and inicio < timestamptz '2026-12-01 00:00:00-03'
  returning inicio
)
select to_char(inicio at time zone 'America/Sao_Paulo', 'YYYY-MM') as mes, count(*) as desmarcados
  from desmarcados
 group by 1
 order by 1;

commit;
