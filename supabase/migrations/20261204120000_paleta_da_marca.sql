-- Paleta dos planos com as cores da marca Nurture. Duas cores antigas eram quase
-- iguais a tons da marca e passam a eles; o resto da paleta não muda.
--   Laranja     #F4A261 -> #F7A57A
--   Azul claro  #A7C7E7 -> #B1D4E0
-- Atualiza a cor dos planos e as cores por status que cada profissional escolheu
-- para o calendário (usuarios.cores_status), para continuarem dentro da paleta.

update planos set cor = '#F7A57A' where upper(cor) = '#F4A261';
update planos set cor = '#B1D4E0' where upper(cor) = '#A7C7E7';

update usuarios u
   set cores_status = (
     select jsonb_object_agg(
              e.chave,
              case upper(e.valor #>> '{}')
                when '#F4A261' then to_jsonb('#F7A57A'::text)
                when '#A7C7E7' then to_jsonb('#B1D4E0'::text)
                else e.valor
              end)
       from jsonb_each(u.cores_status) as e(chave, valor))
 where jsonb_typeof(u.cores_status) = 'object'
   and (upper(u.cores_status::text) like '%#F4A261%' or upper(u.cores_status::text) like '%#A7C7E7%');
