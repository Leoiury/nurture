-- Foto opcional de pacientes, responsáveis, profissionais e usuários. Muitos pacientes são
-- crianças: o bucket é privado e cada foto só abre para quem já vê o cadastro da pessoa
-- (as políticas de leitura das próprias tabelas decidem). Trocar a foto: quem pode editar
-- o cadastro; o profissional e o usuário também trocam a própria. A foto anterior fica
-- guardada no Storage (como os demais arquivos), só deixa de ser usada.

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('fotos', 'fotos', false, 5242880, array['image/jpeg', 'image/png', 'image/webp']);

alter table pacientes add column foto text;
alter table responsaveis add column foto text;
alter table profissionais add column foto text;
alter table usuarios add column foto text;

-- Envio: caminho "<tipo>/<id>/<arquivo>"; só vale depois de registrado por definir_foto.
create policy "fotos: enviar" on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'fotos'
    and split_part(name, '/', 1) in ('pacientes', 'responsaveis', 'profissionais', 'usuarios')
  );

-- Leitura: só a foto em uso de um cadastro que este login vê (RLS de cada tabela).
create policy "fotos: ler as dos cadastros visíveis" on storage.objects
  for select to authenticated
  using (
    bucket_id = 'fotos'
    and (
      exists (select 1 from public.pacientes p where p.foto = name)
      or exists (select 1 from public.responsaveis r where r.foto = name)
      or exists (select 1 from public.profissionais p where p.foto = name)
      or exists (select 1 from public.usuarios u where u.foto = name)
    )
  );

-- Define (ou tira, com null) a foto de uma pessoa.
create function definir_foto(p_tipo text, p_id uuid, p_caminho text) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if auth.uid() is null then
    raise exception 'Sem permissão.';
  end if;
  if p_tipo = 'profissionais' and not (eh_gestao() or p_id = meu_profissional()) then
    raise exception 'Só a gestão ou o próprio profissional trocam a foto.';
  end if;
  if p_tipo = 'usuarios' and not (
    p_id = auth.uid()
    or eh_adm()
    or (eh_gestao() and exists (select 1 from usuarios where id = p_id and perfil <> 'adm'))
  ) then
    raise exception 'Sem permissão para trocar esta foto.';
  end if;
  if p_caminho is not null then
    if split_part(p_caminho, '/', 1) <> p_tipo or split_part(p_caminho, '/', 2) <> p_id::text then
      raise exception 'Foto de outra pessoa.';
    end if;
    if not exists (select 1 from storage.objects where bucket_id = 'fotos' and name = p_caminho and owner_id = auth.uid()::text) then
      raise exception 'Foto não encontrada.';
    end if;
  end if;

  case p_tipo
    when 'pacientes' then update pacientes set foto = p_caminho where id = p_id;
    when 'responsaveis' then update responsaveis set foto = p_caminho where id = p_id;
    when 'profissionais' then update profissionais set foto = p_caminho where id = p_id;
    when 'usuarios' then update usuarios set foto = p_caminho where id = p_id;
    else raise exception 'Tipo de pessoa inválido.';
  end case;
  if not found then
    raise exception 'Cadastro não encontrado.';
  end if;
end;
$$;

revoke all on function definir_foto(text, uuid, text) from public, anon;
grant execute on function definir_foto(text, uuid, text) to authenticated;
