-- Complemento da integração 2.1: execute após orbita-integracao-2-1.sql.
-- Não amplia escrita direta nem altera as políticas existentes.
begin;
create or replace function public.orbita_criar_planejamento(dados jsonb, materiais jsonb default null)
returns uuid language plpgsql security definer set search_path = public, pg_temp as $$
declare novo_id uuid; turma uuid;
begin
 if auth.uid() is null then raise exception 'Entre na sua conta.'; end if;
 turma := (dados->>'turma_id')::uuid;
 if not exists (select 1 from public.turmas t where t.id = turma
   and (t.professor_id = auth.uid() or public.nac_is_admin()))
 then raise exception 'Você não tem permissão para planejar essa turma.'; end if;
 if coalesce(length(trim(dados->>'titulo')),0) = 0
   or nullif(dados->>'data_prevista','') is null
 then raise exception 'Informe título e data prevista.'; end if;
 insert into public.planejamentos(turma_id,titulo,descricao,data_prevista,status)
 values (turma,trim(dados->>'titulo'),nullif(trim(dados->>'descricao'),''),(dados->>'data_prevista')::date,'pendente')
 returning id into novo_id;
 if materiais is not null and materiais <> 'null'::jsonb then
   perform public.orbita_enviar_solicitacao(materiais || jsonb_build_object('planejamento_id',novo_id,'categoria','materiais'));
 end if;
 return novo_id;
end $$;
revoke all on function public.orbita_criar_planejamento(jsonb,jsonb) from public, anon;
grant execute on function public.orbita_criar_planejamento(jsonb,jsonb) to authenticated;
notify pgrst, 'reload schema';
commit;