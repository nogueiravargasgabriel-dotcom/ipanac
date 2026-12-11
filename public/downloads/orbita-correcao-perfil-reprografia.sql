-- Orbita — corrige a ambiguidade de usuario sem alterar contas ou arquivos.
-- Execute no SQL Editor do banco existente; não repita a instalação da agenda.
begin;
create or replace function public.orbita_definir_reprografia(usuario uuid,ativo boolean)
returns void language plpgsql security definer set search_path=public,pg_temp as $$
begin
 if auth.uid() is null or not public.nac_is_admin() then raise exception 'Apenas a coordenação pode atribuir perfis.';end if;
 if not exists(select 1 from public.usuarios u where u.id=$1 and u.role='professor') then raise exception 'Selecione uma conta não administrativa existente.';end if;
 perform 1 from public.usuarios u where u.id=$1 for update;
 if $2 then
  if exists(select 1 from public.turmas t where t.professor_id=$1) or exists(select 1 from public.orbita_aulas_agendadas a where a.professor_id=$1 and a.situacao='ativo') then raise exception 'Remova os vínculos de docência antes de atribuir Reprografia.';end if;
  insert into public.orbita_papeis_usuario(usuario_id,papel,atribuido_por) values($1,'reprografia',auth.uid()) on conflict(usuario_id) do update set atribuido_por=auth.uid(),atualizado_em=clock_timestamp();
 else delete from public.orbita_papeis_usuario p where p.usuario_id=$1;end if;
end $$;
revoke all on function public.orbita_definir_reprografia(uuid,boolean) from public,anon;
grant execute on function public.orbita_definir_reprografia(uuid,boolean) to authenticated;
notify pgrst,'reload schema';
commit;