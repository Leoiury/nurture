-- Desfaz o scripts/dia-zero.sql: volta para "marcado" os atendimentos que ele desmarcou
-- e que ninguém mexeu depois (continuam desmarcados com o motivo do dia zero).

begin;

with voltaram as (
  update atendimentos
     set status = 'marcado',
         motivo_desmarcacao = null
   where excluido_em is null
     and status = 'desmarcado'
     and motivo_desmarcacao = 'Dia zero: não lançado até 30/11/2026'
  returning id
)
select count(*) as voltaram_para_marcado from voltaram;

commit;
