-- Órbita: Secretaria. Execute no mesmo banco externo do Órbita, após Agenda e avaliações.
-- Preserva chamadas e notas. Atestados justificam sem reescrever a frequência.
begin;
do $$begin
 if to_regclass('public.orbita_papeis_usuario') is null or to_regclass('public.estudantes_turmas') is null or to_regclass('public.frequencias') is null then raise exception 'Instale Agenda e avaliações no banco do Órbita antes deste complemento.';end if;
end$$;
alter table public.orbita_papeis_usuario drop constraint if exists orbita_papeis_usuario_papel_check;
alter table public.orbita_papeis_usuario add constraint orbita_papeis_usuario_papel_check check(papel in ('reprografia','secretaria'));
create or replace function public.orbita_papel() returns text language sql stable security definer set search_path=public,pg_temp as $$
 select case when auth.uid() is null then null when public.nac_is_admin() then 'admin' else coalesce((select p.papel from public.orbita_papeis_usuario p where p.usuario_id=auth.uid()),(select u.role from public.usuarios u where u.id=auth.uid() and u.role='professor')) end
$$;
create or replace function public.orbita_definir_perfil(usuario uuid,papel text) returns void language plpgsql security definer set search_path=public,pg_temp as $$
begin
 if auth.uid() is null or not public.nac_is_admin() then raise exception 'Apenas a coordenação atribui perfis.';end if;
 if $2 not in ('professor','secretaria','reprografia') or $2 is null then raise exception 'Perfil inválido.';end if;
 perform 1 from public.usuarios u where u.id=$1 for update;
 if not exists(select 1 from public.usuarios u where u.id=$1 and u.role='professor') then raise exception 'Selecione uma conta não administrativa existente.';end if;
 if $2<>'professor' and (exists(select 1 from public.turmas t where t.professor_id=$1) or exists(select 1 from public.orbita_aulas_agendadas a where a.professor_id=$1 and a.situacao='ativo')) then raise exception 'Remova os vínculos de professor antes de atribuir este perfil.';end if;
 if $2='professor' then delete from public.orbita_papeis_usuario p where p.usuario_id=$1;
 else insert into public.orbita_papeis_usuario(usuario_id,papel,atribuido_por) values($1,$2,auth.uid()) on conflict(usuario_id) do update set papel=excluded.papel,atribuido_por=excluded.atribuido_por,atualizado_em=clock_timestamp();end if;
end$$;
-- Mantém compatibilidade com chamadas antigas sem conservar um perfil incorreto.
create or replace function public.orbita_definir_reprografia(usuario uuid,ativo boolean) returns void language plpgsql security definer set search_path=public,pg_temp as $$begin perform public.orbita_definir_perfil($1,case when $2 then 'reprografia' else 'professor' end);end$$;
create or replace function public.orbita_secretaria_autorizada() returns boolean language sql stable security definer set search_path=public,pg_temp as $$select auth.uid() is not null and (public.nac_is_admin() or public.orbita_papel()='secretaria')$$;
create table if not exists public.orbita_secretaria_historico(id uuid primary key default gen_random_uuid(),estudante_id uuid not null references public.estudantes(id),acao text not null,dados jsonb not null,autor_id uuid not null references public.usuarios(id),criado_em timestamptz not null default now());
grant select on public.orbita_secretaria_historico to authenticated;grant all on public.orbita_secretaria_historico to service_role;
alter table public.orbita_secretaria_historico enable row level security;
drop policy if exists orbita_secretaria_historico_read on public.orbita_secretaria_historico;
create policy orbita_secretaria_historico_read on public.orbita_secretaria_historico for select to authenticated using(public.orbita_secretaria_autorizada());
create table if not exists public.orbita_atestados(id uuid primary key default gen_random_uuid(),estudante_id uuid not null references public.estudantes(id),inicio date not null,fim date not null,justificativa text not null check(length(trim(justificativa)) between 1 and 1000),autor_id uuid not null references public.usuarios(id),criado_em timestamptz not null default now(),check(fim>=inicio));
grant select on public.orbita_atestados to authenticated;grant all on public.orbita_atestados to service_role;
alter table public.orbita_atestados enable row level security;
drop policy if exists orbita_atestado_read on public.orbita_atestados;
create policy orbita_atestado_read on public.orbita_atestados for select to authenticated using(public.orbita_secretaria_autorizada());
-- Nenhuma política legada pode conceder acesso direto a áreas fora do escopo.
do $$declare t text;begin
 for t in select tablename from pg_tables where schemaname='public' and tablename not in ('usuarios','orbita_papeis_usuario','orbita_atestados','orbita_secretaria_historico') loop
  if exists(select 1 from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='public' and c.relname=t and c.relrowsecurity) then
   execute format('drop policy if exists orbita_secretaria_restrita on public.%I',t);
   execute format('create policy orbita_secretaria_restrita on public.%I as restrictive for all to authenticated using (public.orbita_papel() is distinct from ''secretaria'') with check (public.orbita_papel() is distinct from ''secretaria'')',t);
  end if;
 end loop;
end$$;
-- O login pode ler somente o próprio perfil; a Secretaria nunca edita contas.
drop policy if exists orbita_secretaria_usuario_read on public.usuarios;
create policy orbita_secretaria_usuario_read on public.usuarios as restrictive for select to authenticated using(public.orbita_papel() is distinct from 'secretaria' or id=auth.uid());
drop policy if exists orbita_secretaria_usuario_insert on public.usuarios;
create policy orbita_secretaria_usuario_insert on public.usuarios as restrictive for insert to authenticated with check(public.orbita_papel() is distinct from 'secretaria');
drop policy if exists orbita_secretaria_usuario_update on public.usuarios;
create policy orbita_secretaria_usuario_update on public.usuarios as restrictive for update to authenticated using(public.orbita_papel() is distinct from 'secretaria') with check(public.orbita_papel() is distinct from 'secretaria');
drop policy if exists orbita_secretaria_usuario_delete on public.usuarios;
create policy orbita_secretaria_usuario_delete on public.usuarios as restrictive for delete to authenticated using(public.orbita_papel() is distinct from 'secretaria');
create or replace function public.orbita_secretaria_dados() returns jsonb language plpgsql security definer set search_path=public,pg_temp as $$begin
 if not public.orbita_secretaria_autorizada() then raise exception 'Acesso exclusivo da Secretaria e coordenação.';end if;
 return jsonb_build_object(
 'estudantes',coalesce((select jsonb_agg(jsonb_build_object('id',s.id,'nome_completo',s.nome_completo,'ativo',s.ativo) order by s.nome_completo) from public.estudantes s),'[]'::jsonb),
 'turmas',coalesce((select jsonb_agg(jsonb_build_object('id',t.id,'nome',t.nome,'ano_letivo',t.ano_letivo) order by t.nome) from public.turmas t),'[]'::jsonb),
 'vinculos',coalesce((select jsonb_agg(jsonb_build_object('estudante_id',m.estudante_id,'turma_id',m.turma_id)) from public.estudantes_turmas m),'[]'::jsonb),
 'atestados',coalesce((select jsonb_agg(a order by a.criado_em desc) from public.orbita_atestados a),'[]'::jsonb),
 'historico',coalesce((select jsonb_agg(h order by h.criado_em desc) from public.orbita_secretaria_historico h),'[]'::jsonb));
end$$;
create or replace function public.orbita_secretaria_faltas(inicio date,fim date,turma uuid default null,estudante uuid default null) returns jsonb language plpgsql security definer set search_path=public,pg_temp as $$begin
 if not public.orbita_secretaria_autorizada() then raise exception 'Acesso exclusivo da Secretaria e coordenação.';end if;
 if $1 is null or $2 is null or $2<$1 or $2-$1>366 then raise exception 'Selecione um intervalo de até 366 dias.';end if;
 return jsonb_build_object('aulas',coalesce((select jsonb_agg(jsonb_build_object('id',a.id,'turma_id',a.turma_id,'data_aula',a.data_aula)) from public.aulas_diario a where a.data_aula between $1 and $2 and ($3 is null or a.turma_id=$3)),'[]'::jsonb),
 'frequencias',coalesce((select jsonb_agg(jsonb_build_object('aula_id',f.aula_id,'estudante_id',f.estudante_id,'status',f.status)) from public.frequencias f join public.aulas_diario a on a.id=f.aula_id where a.data_aula between $1 and $2 and ($3 is null or a.turma_id=$3) and ($4 is null or f.estudante_id=$4)),'[]'::jsonb));
end$$;
create or replace function public.orbita_secretaria_salvar_estudante(dados jsonb) returns uuid language plpgsql security definer set search_path=public,pg_temp as $$declare sid uuid;nome text;ts uuid[];before_data jsonb;begin
 if not public.orbita_secretaria_autorizada() then raise exception 'Acesso exclusivo da Secretaria e coordenação.';end if;
 sid=nullif(dados->>'id','')::uuid;nome=trim(dados->>'nome_completo');
 if nome is null or length(nome) not between 1 and 200 then raise exception 'Informe o nome completo, com até 200 caracteres.';end if;
 if jsonb_typeof(dados->'turmas') is distinct from 'array' then raise exception 'Informe as turmas do estudante.';end if;
 select coalesce(array_agg(distinct value::uuid),'{}'::uuid[]) into ts from jsonb_array_elements_text(dados->'turmas');
 if exists(select 1 from unnest(ts) x where not exists(select 1 from public.turmas t where t.id=x)) then raise exception 'Turma não encontrada.';end if;
 if sid is null then insert into public.estudantes(nome_completo,ativo) values(nome,coalesce((dados->>'ativo')::boolean,true)) returning id into sid;
 else
  perform 1 from public.estudantes s where s.id=sid for update;if not found then raise exception 'Estudante não encontrado.';end if;
  select jsonb_build_object('nome_completo',s.nome_completo,'ativo',s.ativo,'turmas',coalesce((select jsonb_agg(m.turma_id) from public.estudantes_turmas m where m.estudante_id=sid),'[]'::jsonb)) into before_data from public.estudantes s where s.id=sid;
  update public.estudantes set nome_completo=nome,ativo=coalesce((dados->>'ativo')::boolean,true) where id=sid;
 end if;
 delete from public.estudantes_turmas m where m.estudante_id=sid and not(m.turma_id=any(ts));
 insert into public.estudantes_turmas(estudante_id,turma_id) select sid,x from unnest(ts) x where not exists(select 1 from public.estudantes_turmas m where m.estudante_id=sid and m.turma_id=x);
 insert into public.orbita_secretaria_historico(estudante_id,acao,dados,autor_id) values(sid,case when before_data is null then 'cadastro' else 'atualizacao e movimentacao' end,jsonb_build_object('antes',before_data,'depois',dados),auth.uid());return sid;
end$$;
create or replace function public.orbita_secretaria_atestado(dados jsonb) returns uuid language plpgsql security definer set search_path=public,pg_temp as $$declare aid uuid;sid uuid;begin
 if not public.orbita_secretaria_autorizada() then raise exception 'Acesso exclusivo da Secretaria e coordenação.';end if;
 sid=(dados->>'estudante_id')::uuid;
 perform 1 from public.estudantes s where s.id=sid for update;if not found then raise exception 'Estudante não encontrado.';end if;
 if nullif(dados->>'inicio','') is null or nullif(dados->>'fim','') is null then raise exception 'Informe as datas do atestado.';end if;
 insert into public.orbita_atestados(estudante_id,inicio,fim,justificativa,autor_id) values(sid,(dados->>'inicio')::date,(dados->>'fim')::date,trim(dados->>'justificativa'),auth.uid()) returning id into aid;
 insert into public.orbita_secretaria_historico(estudante_id,acao,dados,autor_id) values(sid,'atestado',dados,auth.uid());return aid;
end$$;
do $$declare f regprocedure;begin
 for f in select p.oid::regprocedure from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and p.proname in ('orbita_papel','orbita_definir_perfil','orbita_definir_reprografia','orbita_secretaria_autorizada','orbita_secretaria_dados','orbita_secretaria_faltas','orbita_secretaria_salvar_estudante','orbita_secretaria_atestado') loop
 execute format('revoke all on function %s from public,anon',f);execute format('grant execute on function %s to authenticated',f);
 end loop;
end$$;
notify pgrst,'reload schema';
commit;
