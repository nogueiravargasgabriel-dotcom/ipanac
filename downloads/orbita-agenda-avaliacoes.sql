-- Orbita — turmas, agenda, avaliações e Reprografia.
-- Execute uma vez no SQL Editor do banco EXISTENTE. Não cria banco paralelo.
-- Arquivos usam a API nativa de armazenamento; nenhuma inserção em storage.buckets.
begin;
do $$ begin
 if to_regclass('public.turmas') is null or to_regclass('public.usuarios') is null or to_regclass('public.turma_dias_aula') is null or to_regclass('public.orbita_calendario_eventos') is null or to_regclass('storage.objects') is null then raise exception 'Este banco não contém a estrutura atual do Orbita e o armazenamento. Confirme o projeto.';end if;
 if not exists(select 1 from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and p.proname='nac_is_admin') then raise exception 'Função de autorização da coordenação ausente.';end if;
 if exists(select 1 from storage.buckets where id='orbita-avaliacoes' and public) then raise exception 'O armazenamento orbita-avaliacoes deve ser privado antes desta instalação.';end if;
end $$;
alter table public.turmas add column if not exists extraclasse boolean not null default false;
create table public.orbita_papeis_usuario (
 usuario_id uuid primary key references public.usuarios(id),papel text not null check(papel='reprografia'),atribuido_por uuid not null references public.usuarios(id),atualizado_em timestamptz not null default now()
);
grant select on public.orbita_papeis_usuario to authenticated;
grant all on public.orbita_papeis_usuario to service_role;
alter table public.orbita_papeis_usuario enable row level security;
create policy orbita_papel_select on public.orbita_papeis_usuario for select to authenticated using(usuario_id=auth.uid() or public.nac_is_admin());
create function public.orbita_papel() returns text language sql stable security definer set search_path=public,pg_temp as $$
 select case when auth.uid() is null then null when public.nac_is_admin() then 'admin' when exists(select 1 from orbita_papeis_usuario where usuario_id=auth.uid()) then 'reprografia' when exists(select 1 from usuarios where id=auth.uid() and role='professor') then 'professor' else null end
$$;
revoke all on function public.orbita_papel() from public,anon;
grant execute on function public.orbita_papel() to authenticated;
create table public.orbita_aulas_agendadas (
 id uuid primary key default gen_random_uuid(),turma_id uuid not null references public.turmas(id),professor_id uuid not null references public.usuarios(id),
 data_aula date not null,horario_inicio time not null,horario_fim time not null check(horario_fim>horario_inicio),titulo text not null check(length(trim(titulo)) between 1 and 200),
 dia_avaliacao boolean not null default false,situacao text not null default 'ativo' check(situacao in ('ativo','cancelado')),
 criado_por uuid not null references public.usuarios(id),atualizado_em timestamptz not null default now(),unique(turma_id,professor_id,data_aula,horario_inicio)
);
grant select on public.orbita_aulas_agendadas to authenticated;
grant all on public.orbita_aulas_agendadas to service_role;
alter table public.orbita_aulas_agendadas enable row level security;
create policy orbita_aula_select on public.orbita_aulas_agendadas for select to authenticated using(public.nac_is_admin() or (public.orbita_papel()='professor' and professor_id=auth.uid()));
create index orbita_aula_professor_idx on public.orbita_aulas_agendadas(professor_id,data_aula);
create function public.orbita_acessa_turma(turma uuid) returns boolean language sql stable security definer set search_path=public,pg_temp as $$
 select auth.uid() is not null and (public.nac_is_admin() or (public.orbita_papel()='professor' and (exists(select 1 from turmas t where t.id=turma and t.professor_id=auth.uid()) or exists(select 1 from orbita_aulas_agendadas a where a.turma_id=turma and a.professor_id=auth.uid() and a.situacao='ativo'))))
$$;
revoke all on function public.orbita_acessa_turma(uuid) from public,anon;
grant execute on function public.orbita_acessa_turma(uuid) to authenticated;
-- Políticas restritivas complementam, mas nunca ampliam, permissões antigas de escrita.
create policy orbita_turma_vinculo on public.turmas for select to authenticated using(public.orbita_acessa_turma(id));
create policy orbita_turma_scope on public.turmas as restrictive for all to authenticated using(public.orbita_acessa_turma(id)) with check(public.nac_is_admin());
create policy orbita_grade_vinculo on public.turma_dias_aula for select to authenticated using(public.orbita_acessa_turma(turma_id));
create policy orbita_grade_scope on public.turma_dias_aula as restrictive for all to authenticated using(public.orbita_acessa_turma(turma_id)) with check(public.nac_is_admin());
do $$ declare t text;begin
 foreach t in array array['planejamentos','aulas_diario','estudantes','estudantes_turmas','frequencias','orbita_solicitacoes','orbita_solicitacoes_historico','orbita_calendario_eventos','orbita_calendario_historico','orbita_estoque_materiais','orbita_estoque_atendimentos','orbita_estoque_movimentacoes'] loop
  if to_regclass('public.'||t) is not null then execute format('create policy orbita_nao_reprografia on public.%I as restrictive for all to authenticated using (public.nac_is_admin() or public.orbita_papel()=''professor'') with check (public.nac_is_admin() or public.orbita_papel()=''professor'')',t);end if;
 end loop;
 if to_regclass('public.aulas_diario') is not null then
  execute 'create policy orbita_diario_professor on public.aulas_diario as restrictive for all to authenticated using (public.nac_is_admin() or (professor_id=auth.uid() and public.orbita_acessa_turma(turma_id))) with check (public.nac_is_admin() or (professor_id=auth.uid() and public.orbita_acessa_turma(turma_id)))';
 end if;
 if to_regclass('public.planejamentos') is not null then execute 'create policy orbita_plano_scope on public.planejamentos as restrictive for all to authenticated using (public.orbita_acessa_turma(turma_id)) with check (public.orbita_acessa_turma(turma_id))';end if;
 if to_regclass('public.estudantes_turmas') is not null then execute 'create policy orbita_matricula_scope on public.estudantes_turmas as restrictive for all to authenticated using (public.orbita_acessa_turma(turma_id)) with check (public.nac_is_admin())';end if;
 if to_regclass('public.estudantes') is not null and to_regclass('public.estudantes_turmas') is not null then execute 'create policy orbita_estudante_scope on public.estudantes as restrictive for all to authenticated using (public.nac_is_admin() or exists(select 1 from public.estudantes_turmas m where m.estudante_id=id and public.orbita_acessa_turma(m.turma_id))) with check (public.nac_is_admin())';end if;
 if to_regclass('public.frequencias') is not null and to_regclass('public.aulas_diario') is not null then execute 'create policy orbita_frequencia_scope on public.frequencias as restrictive for all to authenticated using (public.nac_is_admin() or exists(select 1 from public.aulas_diario a where a.id=aula_id and a.professor_id=auth.uid() and public.orbita_acessa_turma(a.turma_id))) with check (public.nac_is_admin() or exists(select 1 from public.aulas_diario a where a.id=aula_id and a.professor_id=auth.uid() and public.orbita_acessa_turma(a.turma_id)))';end if;
end $$;
create function public.orbita_definir_reprografia(usuario uuid,ativo boolean) returns void language plpgsql security definer set search_path=public,pg_temp as $$
begin
 if auth.uid() is null or not public.nac_is_admin() then raise exception 'Apenas a coordenação pode atribuir perfis.';end if;
 if not exists(select 1 from public.usuarios u where u.id=$1 and u.role='professor') then raise exception 'Selecione uma conta não administrativa existente.';end if;
 -- Serializa atribuição do perfil com cadastro de aulas.
 perform 1 from public.usuarios u where u.id=$1 for update;
 if $2 then
  if exists(select 1 from public.turmas t where t.professor_id=$1) or exists(select 1 from public.orbita_aulas_agendadas a where a.professor_id=$1 and a.situacao='ativo') then raise exception 'Remova os vínculos de docência antes de atribuir Reprografia.';end if;
  insert into public.orbita_papeis_usuario(usuario_id,papel,atribuido_por) values($1,'reprografia',auth.uid()) on conflict(usuario_id) do update set atribuido_por=auth.uid(),atualizado_em=clock_timestamp();
 else delete from public.orbita_papeis_usuario p where p.usuario_id=$1;end if;
end $$;
revoke all on function public.orbita_definir_reprografia(uuid,boolean) from public,anon;
grant execute on function public.orbita_definir_reprografia(uuid,boolean) to authenticated;
create function public.orbita_salvar_aula(dados jsonb,aula uuid default null) returns uuid language plpgsql security definer set search_path=public,pg_temp as $$
declare novo uuid;anterior orbita_aulas_agendadas;professor uuid;begin
 if auth.uid() is null or not public.nac_is_admin() then raise exception 'Apenas a coordenação cadastra aulas e avaliações.';end if;
 professor:=(dados->>'professor_id')::uuid;
 perform 1 from usuarios where id=professor for update;
 if not exists(select 1 from usuarios where id=professor and role='professor') or exists(select 1 from orbita_papeis_usuario where usuario_id=professor) then raise exception 'Selecione um professor, não uma conta de Reprografia.';end if;
 if not exists(select 1 from turmas where id=(dados->>'turma_id')::uuid) then raise exception 'Turma não encontrada.';end if;
 if exists(select 1 from orbita_calendario_eventos e join turmas t on t.id=(dados->>'turma_id')::uuid where e.situacao='ativo' and e.bloqueia_aulas and (dados->>'data_aula')::date between e.data_inicio and e.data_final and (e.abrangencia='institucional' or e.abrangencia='turmas' and t.id=any(e.turma_ids) or e.abrangencia='modalidades' and t.modalidade=any(e.modalidades))) and coalesce(dados->>'situacao','ativo')='ativo' then raise exception 'Data bloqueada pelo Calendário Institucional.';end if;
 if aula is null then
  insert into orbita_aulas_agendadas(turma_id,professor_id,data_aula,horario_inicio,horario_fim,titulo,dia_avaliacao,situacao,criado_por) values((dados->>'turma_id')::uuid,professor,(dados->>'data_aula')::date,(dados->>'horario_inicio')::time,(dados->>'horario_fim')::time,trim(dados->>'titulo'),coalesce((dados->>'dia_avaliacao')::boolean,false),coalesce(dados->>'situacao','ativo'),auth.uid()) returning id into novo;
 else
  select * into anterior from orbita_aulas_agendadas where id=aula for update;
  if not found then raise exception 'Aula não encontrada.';end if;
  if (dados->>'versao')::timestamptz is distinct from anterior.atualizado_em then raise exception 'A aula mudou. Atualize antes de editar.';end if;
  if exists(select 1 from orbita_avaliacoes where aula_id=aula) and (anterior.professor_id<>professor or anterior.turma_id<>(dados->>'turma_id')::uuid or anterior.data_aula<>(dados->>'data_aula')::date) then raise exception 'Aula com provas enviadas: preserve professor, turma e data; cancele e crie outra aula para reorganizar.';end if;
  update orbita_aulas_agendadas set turma_id=(dados->>'turma_id')::uuid,professor_id=professor,data_aula=(dados->>'data_aula')::date,horario_inicio=(dados->>'horario_inicio')::time,horario_fim=(dados->>'horario_fim')::time,titulo=trim(dados->>'titulo'),dia_avaliacao=coalesce((dados->>'dia_avaliacao')::boolean,false),situacao=coalesce(dados->>'situacao','ativo'),atualizado_em=clock_timestamp() where id=aula;novo:=aula;
 end if;return novo;
end $$;
revoke all on function public.orbita_salvar_aula(jsonb,uuid) from public,anon;
grant execute on function public.orbita_salvar_aula(jsonb,uuid) to authenticated;
create table public.orbita_avaliacoes (
 id uuid primary key default gen_random_uuid(),aula_id uuid not null references public.orbita_aulas_agendadas(id),professor_id uuid not null references public.usuarios(id),
 versao integer not null check(versao>0),nome_arquivo text not null check(length(nome_arquivo) between 1 and 200 and lower(nome_arquivo) like '%.docx'),tamanho bigint not null check(tamanho>0 and tamanho<=10485760),
 caminho text not null unique,status text not null default 'pendente' check(status in ('pendente','aprovada','recusada','ajustes_solicitados')),enviado boolean not null default false,atual boolean not null default false,
 devolutiva text not null default '' check(length(devolutiva)<=2000),decidido_por uuid references public.usuarios(id),criado_em timestamptz not null default now(),atualizado_em timestamptz not null default now(),unique(aula_id,versao)
);
grant select on public.orbita_avaliacoes to authenticated;
grant all on public.orbita_avaliacoes to service_role;
alter table public.orbita_avaliacoes enable row level security;
create unique index orbita_avaliacao_atual_idx on public.orbita_avaliacoes(aula_id) where atual;
create index orbita_avaliacao_professor_idx on public.orbita_avaliacoes(professor_id,criado_em);
create policy orbita_avaliacao_select on public.orbita_avaliacoes for select to authenticated using(public.nac_is_admin() or (public.orbita_papel()='professor' and professor_id=auth.uid()) or (public.orbita_papel()='reprografia' and enviado and atual and status='aprovada' and exists(select 1 from public.orbita_aulas_agendadas a where a.id=aula_id and a.situacao='ativo' and a.dia_avaliacao)));
-- Reprografia consulta somente os dados de aula necessários para impressão.
create policy orbita_aula_reprografia on public.orbita_aulas_agendadas for select to authenticated using(public.orbita_papel()='reprografia' and situacao='ativo' and dia_avaliacao and exists(select 1 from public.orbita_avaliacoes e where e.aula_id=id and e.enviado and e.atual and e.status='aprovada'));
-- Evita recursão de políticas entre aula e avaliação.
create function public.orbita_avaliacao_imprimivel(aula uuid) returns boolean language sql stable security definer set search_path=public,pg_temp as $$ select exists(select 1 from orbita_aulas_agendadas a join orbita_avaliacoes e on e.aula_id=a.id where a.id=aula and a.situacao='ativo' and a.dia_avaliacao and e.enviado and e.atual and e.status='aprovada') $$;
revoke all on function public.orbita_avaliacao_imprimivel(uuid) from public,anon;
grant execute on function public.orbita_avaliacao_imprimivel(uuid) to authenticated;
drop policy orbita_aula_reprografia on public.orbita_aulas_agendadas;
create policy orbita_aula_reprografia on public.orbita_aulas_agendadas for select to authenticated using(public.orbita_papel()='reprografia' and public.orbita_avaliacao_imprimivel(id));
drop policy orbita_avaliacao_select on public.orbita_avaliacoes;
create policy orbita_avaliacao_select on public.orbita_avaliacoes for select to authenticated using(public.nac_is_admin() or (public.orbita_papel()='professor' and professor_id=auth.uid()) or (public.orbita_papel()='reprografia' and enviado and atual and status='aprovada' and public.orbita_avaliacao_imprimivel(aula_id)));
create table public.orbita_avaliacoes_historico (
 id uuid primary key default gen_random_uuid(),avaliacao_id uuid not null references public.orbita_avaliacoes(id),autor_id uuid not null references public.usuarios(id),acao text not null check(acao in ('envio','aprovada','recusada','ajustes_solicitados')),devolutiva text not null default '',criado_em timestamptz not null default now()
);
grant select on public.orbita_avaliacoes_historico to authenticated;
grant all on public.orbita_avaliacoes_historico to service_role;
alter table public.orbita_avaliacoes_historico enable row level security;
create policy orbita_avaliacao_historico_select on public.orbita_avaliacoes_historico for select to authenticated using(public.nac_is_admin() or (public.orbita_papel()='professor' and exists(select 1 from orbita_avaliacoes e where e.id=avaliacao_id and e.professor_id=auth.uid())));
create index orbita_avaliacao_historico_idx on public.orbita_avaliacoes_historico(avaliacao_id,criado_em);
create function public.orbita_preparar_prova(aula uuid,nome text,tamanho bigint) returns public.orbita_avaliacoes language plpgsql security definer set search_path=public,pg_temp as $$
declare a orbita_aulas_agendadas;novo uuid:=gen_random_uuid();v integer;e orbita_avaliacoes;begin
 if auth.uid() is null or public.orbita_papel() is distinct from 'professor' then raise exception 'Apenas o professor da aula envia a prova.';end if;
 select * into a from orbita_aulas_agendadas where id=aula for update;
 if not found or a.professor_id<>auth.uid() or not a.dia_avaliacao or a.situacao<>'ativo' then raise exception 'Envio permitido somente na sua aula marcada como Dia de Avaliação.';end if;
 select coalesce(max(versao),0)+1 into v from orbita_avaliacoes where aula_id=aula;
 insert into orbita_avaliacoes(id,aula_id,professor_id,versao,nome_arquivo,tamanho,caminho) values(novo,aula,auth.uid(),v,nome,tamanho,auth.uid()::text||'/'||novo::text||'/prova.docx') returning * into e;return e;
end $$;
revoke all on function public.orbita_preparar_prova(uuid,text,bigint) from public,anon;
grant execute on function public.orbita_preparar_prova(uuid,text,bigint) to authenticated;
create function public.orbita_finalizar_prova(avaliacao uuid) returns uuid language plpgsql security definer set search_path=public,pg_temp as $$
declare e orbita_avaliacoes;a orbita_aulas_agendadas;begin
 if auth.uid() is null or public.orbita_papel() is distinct from 'professor' then raise exception 'Professor não autorizado.';end if;
 select * into e from orbita_avaliacoes where id=avaliacao;
 if not found or e.professor_id<>auth.uid() then raise exception 'Envio não autorizado.';end if;
 select * into a from orbita_aulas_agendadas where id=e.aula_id for update;
 select * into e from orbita_avaliacoes where id=avaliacao for update;
 if a.professor_id<>auth.uid() or a.situacao<>'ativo' or not a.dia_avaliacao or e.enviado then raise exception 'Aula ou envio indisponível.';end if;
 if exists(select 1 from orbita_avaliacoes where aula_id=e.aula_id and enviado and versao>e.versao) then raise exception 'Já existe uma versão mais recente enviada.';end if;
 if not exists(select 1 from storage.objects o where o.bucket_id='orbita-avaliacoes' and o.name=e.caminho and o.owner_id=auth.uid()::text and o.metadata->>'mimetype'='application/vnd.openxmlformats-officedocument.wordprocessingml.document' and (o.metadata->>'size')::bigint=e.tamanho) then raise exception 'Arquivo DOCX ausente ou metadados inválidos. Conclua o upload antes de enviar.';end if;
 update orbita_avaliacoes set atual=false where aula_id=e.aula_id and atual;
 update orbita_avaliacoes set enviado=true,atual=true,status='pendente',atualizado_em=clock_timestamp() where id=avaliacao;
 insert into orbita_avaliacoes_historico(avaliacao_id,autor_id,acao) values(avaliacao,auth.uid(),'envio');return avaliacao;
end $$;
revoke all on function public.orbita_finalizar_prova(uuid) from public,anon;
grant execute on function public.orbita_finalizar_prova(uuid) to authenticated;
create function public.orbita_decidir_prova(avaliacao uuid,situacao text,resposta text,versao timestamptz) returns uuid language plpgsql security definer set search_path=public,pg_temp as $$
declare e orbita_avaliacoes;a orbita_aulas_agendadas;begin
 if auth.uid() is null or not public.nac_is_admin() then raise exception 'Apenas a coordenação decide avaliações.';end if;
 select * into e from orbita_avaliacoes where id=avaliacao;
 if not found then raise exception 'Prova não encontrada.';end if;
 select * into a from orbita_aulas_agendadas where id=e.aula_id for update;
 select * into e from orbita_avaliacoes where id=avaliacao for update;
 if not e.enviado or not e.atual or a.situacao<>'ativo' or not a.dia_avaliacao then raise exception 'Esta versão não está disponível para decisão.';end if;
 if e.atualizado_em is distinct from versao then raise exception 'A prova mudou. Atualize antes de decidir.';end if;
 if situacao is null or situacao not in ('aprovada','recusada','ajustes_solicitados') or length(coalesce(resposta,''))>2000 then raise exception 'Decisão inválida.';end if;
 if situacao<>'aprovada' and length(trim(coalesce(resposta,'')))=0 then raise exception 'Informe a devolutiva para rejeição ou ajustes.';end if;
 update orbita_avaliacoes set status=situacao,devolutiva=trim(coalesce(resposta,'')),decidido_por=auth.uid(),atualizado_em=clock_timestamp() where id=avaliacao;
 insert into orbita_avaliacoes_historico(avaliacao_id,autor_id,acao,devolutiva) values(avaliacao,auth.uid(),situacao,trim(coalesce(resposta,'')));return avaliacao;
end $$;
revoke all on function public.orbita_decidir_prova(uuid,text,text,timestamptz) from public,anon;
grant execute on function public.orbita_decidir_prova(uuid,text,text,timestamptz) to authenticated;
-- Criação do bucket é pela API nativa, acionada pela coordenação no aplicativo.
create policy orbita_bucket_criar on storage.buckets for insert to authenticated with check(public.nac_is_admin() and id='orbita-avaliacoes' and name='orbita-avaliacoes' and not public and file_size_limit=10485760 and allowed_mime_types=array['application/vnd.openxmlformats-officedocument.wordprocessingml.document']::text[]);
create policy orbita_bucket_guard on storage.buckets as restrictive for all to authenticated using(id<>'orbita-avaliacoes' or public.nac_is_admin()) with check(id<>'orbita-avaliacoes' or (public.nac_is_admin() and not public and file_size_limit=10485760 and allowed_mime_types=array['application/vnd.openxmlformats-officedocument.wordprocessingml.document']::text[]));
create policy orbita_prova_insert on storage.objects for insert to authenticated with check(bucket_id='orbita-avaliacoes' and public.orbita_papel()='professor' and exists(select 1 from public.orbita_avaliacoes e join public.orbita_aulas_agendadas a on a.id=e.aula_id where e.caminho=name and e.professor_id=auth.uid() and not e.enviado and a.professor_id=auth.uid() and a.dia_avaliacao and a.situacao='ativo'));
create policy orbita_prova_select on storage.objects for select to authenticated using(bucket_id='orbita-avaliacoes' and exists(select 1 from public.orbita_avaliacoes e where e.caminho=name));
create policy orbita_prova_delete on storage.objects for delete to authenticated using(bucket_id='orbita-avaliacoes' and public.orbita_papel()='professor' and exists(select 1 from public.orbita_avaliacoes e where e.caminho=name and e.professor_id=auth.uid() and not e.enviado));
create policy orbita_prova_read_guard on storage.objects as restrictive for select to authenticated using(bucket_id<>'orbita-avaliacoes' or exists(select 1 from public.orbita_avaliacoes e where e.caminho=name));
create policy orbita_prova_upload_guard on storage.objects as restrictive for insert to authenticated with check(bucket_id<>'orbita-avaliacoes' or (public.orbita_papel()='professor' and exists(select 1 from public.orbita_avaliacoes e join public.orbita_aulas_agendadas a on a.id=e.aula_id where e.caminho=name and e.professor_id=auth.uid() and not e.enviado and a.professor_id=auth.uid() and a.dia_avaliacao and a.situacao='ativo')));
create policy orbita_prova_immutable on storage.objects as restrictive for update to authenticated using(bucket_id<>'orbita-avaliacoes') with check(bucket_id<>'orbita-avaliacoes');
create policy orbita_prova_delete_guard on storage.objects as restrictive for delete to authenticated using(bucket_id<>'orbita-avaliacoes' or (public.orbita_papel()='professor' and exists(select 1 from public.orbita_avaliacoes e where e.caminho=name and e.professor_id=auth.uid() and not e.enviado)));
create policy orbita_prova_anon on storage.objects as restrictive for select to anon using(bucket_id<>'orbita-avaliacoes');
create function public.orbita_importar_grade(dados jsonb) returns jsonb language plpgsql security definer set search_path=public,pg_temp as $$
declare r jsonb;t uuid;p uuid;turmas integer:=0;grades integer:=0;aulas integer:=0;begin
 if auth.uid() is null or not public.nac_is_admin() then raise exception 'Apenas a coordenação importa turmas e horários.';end if;
 if jsonb_typeof(dados->'turmas') is distinct from 'array' or jsonb_typeof(dados->'grades') is distinct from 'array' or jsonb_typeof(dados->'aulas') is distinct from 'array' then raise exception 'Planilha inválida.';end if;
 if jsonb_array_length(dados->'turmas')+jsonb_array_length(dados->'grades')+jsonb_array_length(dados->'aulas') not between 1 and 1000 then raise exception 'Importe entre 1 e 1.000 registros.';end if;
 -- Serializa importações e cadastros em lote pelo mesmo caminho.
 perform pg_advisory_xact_lock(610204);
 for r in select value from jsonb_array_elements(dados->'turmas') loop
  if coalesce(length(trim(r->>'nome')),0) not between 1 and 200 or (r->>'ano_letivo') is null or (r->>'ano_letivo')::integer not between 2000 and 2100 then raise exception 'Turmas: nome ou ano inválido.';end if;
  if exists(select 1 from public.turmas where lower(trim(nome))=lower(trim(r->>'nome'))) then raise exception 'Turma duplicada: %.',r->>'nome';end if;
  p:=nullif(r->>'professor_id','')::uuid;
  if p is not null then perform 1 from usuarios where id=p for update;if not exists(select 1 from usuarios where id=p and role='professor') or exists(select 1 from orbita_papeis_usuario where usuario_id=p) then raise exception 'Professor inválido na aba Turmas.';end if;end if;
  insert into public.turmas(nome,modalidade,professor_id,ano_letivo,extraclasse) values(trim(r->>'nome'),nullif(trim(r->>'modalidade'),''),p,(r->>'ano_letivo')::integer,coalesce((r->>'extraclasse')::boolean,false));turmas:=turmas+1;
 end loop;
 for r in select value from jsonb_array_elements(dados->'grades') loop
  select id into t from public.turmas where lower(trim(nome))=lower(trim(r->>'turma'));
  if not found then raise exception 'Grade semanal: turma não encontrada.';end if;
  if (r->>'dia_semana')::integer not between 0 and 6 or coalesce(r->>'horario','')!~ '^([01][0-9]|2[0-3]):[0-5][0-9] - ([01][0-9]|2[0-3]):[0-5][0-9]$' or split_part(r->>'horario',' - ',2)<=split_part(r->>'horario',' - ',1) then raise exception 'Grade semanal: dia ou horário inválido.';end if;
  if exists(select 1 from turma_dias_aula where turma_id=t and dia_semana=(r->>'dia_semana')::integer and ativo) then raise exception 'Grade já cadastrada para a turma nesse dia. Use Editar turma.';end if;
  insert into turma_dias_aula(turma_id,dia_semana,horario,ativo) values(t,(r->>'dia_semana')::integer,r->>'horario',true) on conflict(turma_id,dia_semana) do update set horario=excluded.horario,ativo=true;grades:=grades+1;
 end loop;
 for r in select value from jsonb_array_elements(dados->'aulas') loop
  select id into t from public.turmas where lower(trim(nome))=lower(trim(r->>'turma'));if not found then raise exception 'Aulas agendadas: turma não encontrada.';end if;
  perform orbita_salvar_aula(r||jsonb_build_object('turma_id',t),null);aulas:=aulas+1;
 end loop;
 return jsonb_build_object('turmas',turmas,'grades',grades,'aulas',aulas);
end $$;
revoke all on function public.orbita_importar_grade(jsonb) from public,anon;
grant execute on function public.orbita_importar_grade(jsonb) to authenticated;
notify pgrst,'reload schema';commit;
