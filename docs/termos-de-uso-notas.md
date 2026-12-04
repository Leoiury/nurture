# Notas para os termos de uso do sistema

Pontos a incluir quando os termos de uso do sistema forem redigidos. Cada nota diz o
que o sistema faz e o que os termos precisam informar a quem usa.

## Perfil Desenvolvedor e "ver como"

**O que o sistema faz**

- Existe um perfil de acesso chamado **Desenvolvedor**, destinado a quem dá
  manutenção técnica ao sistema. Ele não é usado na rotina da clínica.
- Esse perfil pode **ver o sistema como outro usuário** (recurso "ver como"), para
  conferir problemas e testar mudanças exatamente como aquela pessoa vê a tela.
- Enquanto está "vendo como" alguém, o Desenvolvedor enxerga **tudo o que aquele
  usuário enxerga**, inclusive informações clínicas de pacientes (registros de
  atendimento, anamneses, arquivos) e, se for o caso, dados financeiros.
- Tudo o que o Desenvolvedor faz fica registrado **no nome dele**, nunca no nome do
  usuário que ele está visualizando.
- Se o Desenvolvedor sugerir uma alteração nesse modo, ela não vale de imediato:
  o usuário é notificado e decide se aprova ou não.

**O que os termos precisam informar**

1. Que o acesso técnico existe, quem pode tê-lo (pessoa ou empresa responsável pela
   manutenção) e que ele dá acesso a dados pessoais e de saúde de pacientes.
2. A finalidade: suporte, correção de erros e manutenção. O acesso não é usado para
   outros fins.
3. O dever de sigilo de quem tem esse acesso (dados de saúde são dados sensíveis pela
   LGPD, art. 11).
4. Que o uso desse acesso fica registrado e pode ser consultado pela direção.
5. Que nenhuma alteração feita pelo Desenvolvedor em nome de outro usuário é
   atribuída a esse usuário sem a aprovação dele.

## Fotos das pessoas

**O que o sistema faz**

- Pacientes, responsáveis, profissionais e usuários podem ter uma **foto opcional** no
  cadastro. Quem cadastra a foto é a equipe (ou o próprio profissional/usuário, para a
  sua).
- A foto é reduzida no navegador (recorte quadrado, 400×400) antes de ser enviada e fica
  num **armazenamento privado**: só é aberta por links temporários, e só por quem já
  tem acesso ao cadastro daquela pessoa.
- Ao trocar ou remover a foto, o cadastro deixa de apontar para o arquivo antigo, que
  não pode mais ser aberto por ninguém pelo sistema.

**O que os termos precisam informar**

1. Que a foto é opcional e serve só para identificar a pessoa dentro do sistema.
2. Que a foto de crianças e adolescentes depende do consentimento de um responsável
   legal (LGPD, art. 14).
3. Quem pode ver as fotos (a equipe com acesso ao cadastro) e que elas não são
   publicadas nem compartilhadas fora do sistema.
4. Como pedir a remoção da foto.
