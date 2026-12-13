-- Orbita — lançamento de notas por turma e período.
-- Execute uma vez no SQL Editor do banco EXISTENTE do Orbita.
-- Requer agenda/avaliações e períodos letivos; não modifica políticas existentes.
begin;
do $$ begin
 if to_regclass('public.estudantes') is null or to_regclass('public.estudantes_turmas') is null or to_regclass('public.orbita_periodos_letivos') is null or to_regprocedure('public.orbita_acessa_turma(uuid)') is null or to_regprocedure('public.orbita_papel()') is null then
  raise exception 'Confirme o banco do Orbita e instale os complementos de agenda e períodos letivos antes das notas.';
 end if;
 if not exists(select 1 from information_schema.columns where table_schema='public' and table_name='estudantes' and column_name='ativo') then raise exception 'Cadastro de estudantes incompatível: coluna ativo ausente.';end if;
end $$;
create table public.orbita_notas_configuracoes (
 id uuid primary key default gen_random_uuid(),turma_id uuid not null references public.turmas(id),ano integer not null check(ano between 2000 and 2100),
 regime text not null check(regime in ('bimestre','trimestre','semestre')),numero integer not null check(numero between 1 and 4),
 avaliacoes jsonb not null check(jsonb_typeof(avaliacoes)='array' and jsonb_array_length(avaliacoes) between 1 and 20),
 atualizado_por uuid not null references public.usuarios(id),atualizado_em timestamptz not null default clock_timestamp(),unique(turma_id,ano,regime,numero)
);
grant select on public.orbita_notas_configuracoes to authenticated;
grant all on public.orbita_notas_configuracoes to service_role;
alter table public.orbita_notas_configuracoes enable row level security;
create policy orbita_notas_config_select on public.orbita_notas_configuracoes for select to authenticated using(public.orbita_acessa_turma(turma_id));
create table public.orbita_notas_estudantes (
 configuracao_id uuid not null references public.orbita_notas_configuracoes(id),estudante_id uuid not null references public.estudantes(id),
 notas jsonb not null default '{}' check(jsonb_typeof(notas)='object'),atualizado_por uuid not null references public.usuarios(id),atualizado_em timestamptz not null default clock_timestamp(),primary key(configuracao_id,estudante_id)
);
grant select on public.orbita_notas_estudantes to authenticated;
grant all on public.orbita_notas_estudantes to service_role;
alter table public.orbita_notas_estudantes enable row level security;
create policy orbita_notas_select on public.orbita_notas_estudantes for select to authenticated using(exists(select 1 from public.orbita_notas_configuracoes c where c.id=configuracao_id and public.orbita_acessa_turma(c.turma_id)));
create table public.orbita_notas_historico (
 id uuid primary key default gen_random_uuid(),configuracao_id uuid not null references public.orbita_notas_configuracoes(id),estudante_id uuid references public.estudantes(id),
 acao text not null check(acao in ('configuracao','notas')),antes jsonb,depois jsonb not null,autor_id uuid not null references public.usuarios(id),criado_em timestamptz not null default clock_timestamp()
);
grant select on public.orbita_notas_historico to authenticated;
grant all on public.orbita_notas_historico to service_role;
alter table public.orbita_notas_historico enable row level security;
create policy orbita_notas_historico_select on public.orbita_notas_historico for select to authenticated using(exists(select 1 from public.orbita_notas_configuracoes c where c.id=configuracao_id and public.orbita_acessa_turma(c.turma_id)));
create index orbita_notas_historico_config_idx on public.orbita_notas_historico(configuracao_id,criado_em);
-- Função interna: ausência/null é pendência; zero é uma nota preenchida.
create function public.orbita_validar_notas(definicoes jsonb,valores jsonb) returns void language plpgsql set search_path=public,pg_temp as $$
declare d jsonb;k text;n numeric;begin
 if valores is null or jsonb_typeof(valores)<>'object' then raise exception 'Notas inválidas.';end if;
 for k in select jsonb_object_keys(valores) loop
  if not exists(select 1 from jsonb_array_elements(definicoes) as entry(value) where entry.value->>'codigo'=k) then raise exception 'Avaliação não cadastrada: %.',k;end if;
 end loop;
 for d in select value from jsonb_array_elements(definicoes) loop
  k:=d->>'codigo';if not (valores ? k) or valores->k='null'::jsonb then continue;end if;
  if jsonb_typeof(valores->k)<>'number' then raise exception 'Nota inválida para %.',k;end if;
  n:=(valores->>k)::numeric;
  if n<0 or n>(d->>'maximo')::numeric or n<>round(n,2) then raise exception '%: a nota deve ficar entre 0 e %, com até duas casas decimais.',k,d->>'maximo';end if;
 end loop;
end $$;
revoke all on function public.orbita_validar_notas(jsonb,jsonb) from public,anon,authenticated;
create function public.orbita_configurar_notas(dados jsonb) returns uuid language plpgsql security definer set search_path=public,pg_temp as $$
declare c public.orbita_notas_configuracoes;d jsonb;defs jsonb;tid uuid;yr integer;rg text;num integer;cod text;mx numeric;keys text[]:='{}';r record;novo uuid;begin
 if auth.uid() is null or not public.nac_is_admin() then raise exception 'Apenas a coordenação cadastra avaliações e pontos.';end if;
 tid:=(dados->>'turma_id')::uuid;yr:=(dados->>'ano')::integer;rg:=dados->>'regime';num:=(dados->>'numero')::integer;defs:=dados->'avaliacoes';
 -- Bloqueio por turma serializa inclusive o primeiro cadastro de um período.
 perform 1 from public.turmas t where t.id=tid and t.ano_letivo=yr for update;if not found then raise exception 'Turma ou ano letivo inválido.';end if;
 if not exists(select 1 from public.orbita_periodos_letivos p where p.ano=yr and p.regime=rg and p.numero=num) then raise exception 'Selecione um período letivo cadastrado pela coordenação.';end if;
 if defs is null or jsonb_typeof(defs)<>'array' or jsonb_array_length(defs) not between 1 and 20 then raise exception 'Cadastre de 1 a 20 avaliações.';end if;
 for d in select value from jsonb_array_elements(defs) loop
  cod:=d->>'codigo';if cod is null or cod !~ '^[A-Z0-9_-]{1,12}$' or cod=any(keys) then raise exception 'Códigos de avaliação inválidos ou repetidos.';end if;
  if jsonb_typeof(d->'maximo') is distinct from 'number' then raise exception 'Pontuação máxima inválida.';end if;
  mx:=(d->>'maximo')::numeric;if mx<=0 or mx>100 or mx<>round(mx,2) then raise exception 'Pontuação máxima deve ficar entre 0,01 e 100, com até duas casas decimais.';end if;keys:=array_append(keys,cod);
 end loop;
 select * into c from public.orbita_notas_configuracoes x where x.turma_id=tid and x.ano=yr and x.regime=rg and x.numero=num for update;
 if c.id is not null then
  if c.atualizado_em is distinct from (dados->>'versao')::timestamptz then raise exception 'As avaliações foram alteradas. Atualize a página.';end if;
  for r in select n.notas from public.orbita_notas_estudantes n where n.configuracao_id=c.id loop
   -- Remover uma avaliação já preenchida destruiria seu significado e histórico.
   for cod in select jsonb_object_keys(r.notas) loop
    if r.notas->cod<>'null'::jsonb and not(cod=any(keys)) then raise exception 'Não remova uma avaliação que já possui notas.';end if;
   end loop;
   perform public.orbita_validar_notas(defs,(select coalesce(jsonb_object_agg(j.key,j.value),'{}'::jsonb) from jsonb_each(r.notas) j where j.key=any(keys)));
  end loop;
  update public.orbita_notas_configuracoes x set avaliacoes=defs,atualizado_por=auth.uid(),atualizado_em=clock_timestamp() where x.id=c.id returning x.id into novo;
  -- Limpa somente chaves sem nota de avaliações removidas.
  update public.orbita_notas_estudantes n set notas=(select coalesce(jsonb_object_agg(j.key,j.value),'{}'::jsonb) from jsonb_each(n.notas) j where j.key=any(keys)) where n.configuracao_id=c.id;
 else
  if dados->>'versao' is not null then raise exception 'Configuração desatualizada.';end if;
  insert into public.orbita_notas_configuracoes(turma_id,ano,regime,numero,avaliacoes,atualizado_por) values(tid,yr,rg,num,defs,auth.uid()) returning id into novo;
 end if;
 insert into public.orbita_notas_historico(configuracao_id,acao,antes,depois,autor_id) values(novo,'configuracao',c.avaliacoes,defs,auth.uid());return novo;
end $$;
revoke all on function public.orbita_configurar_notas(jsonb) from public,anon;
grant execute on function public.orbita_configurar_notas(jsonb) to authenticated;
create function public.orbita_lancar_notas(configuracao uuid,versao timestamptz,lancamentos jsonb) returns void language plpgsql security definer set search_path=public,pg_temp as $$
declare c public.orbita_notas_configuracoes;n public.orbita_notas_estudantes;r jsonb;sid uuid;seen uuid[]:='{}';begin
 if auth.uid() is null then raise exception 'Acesso não autorizado.';end if;
 select * into c from public.orbita_notas_configuracoes x where x.id=$1 for update;
 if c.id is null or not public.orbita_acessa_turma(c.turma_id) then raise exception 'Turma não autorizada.';end if;
 if c.atualizado_em is distinct from $2 then raise exception 'As avaliações foram alteradas. Atualize a página.';end if;
 if $3 is null or jsonb_typeof($3)<>'array' or jsonb_array_length($3) not between 1 and 1000 then raise exception 'Envie de 1 a 1.000 estudantes por vez.';end if;
 for r in select value from jsonb_array_elements($3) loop
  sid:=(r->>'estudante_id')::uuid;
  if sid=any(seen) then raise exception 'Estudante repetido.';end if;seen:=array_append(seen,sid);
  if not exists(select 1 from public.estudantes e join public.estudantes_turmas m on m.estudante_id=e.id where m.turma_id=c.turma_id and e.id=sid and e.ativo) then raise exception 'Estudante não está ativo nesta turma.';end if;
  perform public.orbita_validar_notas(c.avaliacoes,r->'notas');
  select * into n from public.orbita_notas_estudantes x where x.configuracao_id=c.id and x.estudante_id=sid;
  if n.atualizado_em is distinct from (r->>'versao')::timestamptz then raise exception 'Notas alteradas por outra pessoa. Atualize a página antes de salvar.';end if;
  insert into public.orbita_notas_estudantes(configuracao_id,estudante_id,notas,atualizado_por) values(c.id,sid,r->'notas',auth.uid())
  on conflict(configuracao_id,estudante_id) do update set notas=excluded.notas,atualizado_por=excluded.atualizado_por,atualizado_em=clock_timestamp();
  if n.notas is distinct from r->'notas' then insert into public.orbita_notas_historico(configuracao_id,estudante_id,acao,antes,depois,autor_id) values(c.id,sid,'notas',n.notas,r->'notas',auth.uid());end if;
 end loop;
end $$;
revoke all on function public.orbita_lancar_notas(uuid,timestamptz,jsonb) from public,anon;
grant execute on function public.orbita_lancar_notas(uuid,timestamptz,jsonb) to authenticated;
create function public.orbita_exportar_notas(configuracao uuid) returns jsonb language plpgsql security definer set search_path=public,pg_temp as $$
declare c public.orbita_notas_configuracoes;faltas text;students jsonb;scores jsonb;begin
 if auth.uid() is null then raise exception 'Acesso não autorizado.';end if;
 select * into c from public.orbita_notas_configuracoes x where x.id=$1 for update;
 if c.id is null or not public.orbita_acessa_turma(c.turma_id) then raise exception 'Turma não autorizada.';end if;
 select jsonb_agg(jsonb_build_object('id',e.id,'nome_completo',e.nome_completo) order by e.nome_completo) into students from public.estudantes e where e.ativo and exists(select 1 from public.estudantes_turmas m where m.turma_id=c.turma_id and m.estudante_id=e.id);
 if students is null then raise exception 'Nenhum estudante ativo nesta turma.';end if;
 select string_agg((s->>'nome_completo')||': '||(d->>'codigo'),'; ') into faltas from jsonb_array_elements(students) s cross join jsonb_array_elements(c.avaliacoes) d left join public.orbita_notas_estudantes n on n.configuracao_id=c.id and n.estudante_id=(s->>'id')::uuid where n.notas->(d->>'codigo') is null or n.notas->(d->>'codigo')='null'::jsonb;
 if faltas is not null then raise exception 'Notas pendentes: %. Preencha tudo antes de baixar para assinatura.',faltas;end if;
 select jsonb_agg(jsonb_build_object('estudante_id',n.estudante_id,'notas',n.notas)) into scores from public.orbita_notas_estudantes n where n.configuracao_id=c.id and exists(select 1 from jsonb_array_elements(students) s where (s->>'id')::uuid=n.estudante_id);
 return jsonb_build_object('turma',(select t.nome from public.turmas t where t.id=c.turma_id),'professor',(select u.nome from public.usuarios u join public.turmas t on t.professor_id=u.id where t.id=c.turma_id),'ano',c.ano,'regime',c.regime,'numero',c.numero,'avaliacoes',c.avaliacoes,'estudantes',students,'notas',scores,'emitido_em',clock_timestamp());
end $$;
revoke all on function public.orbita_exportar_notas(uuid) from public,anon;
grant execute on function public.orbita_exportar_notas(uuid) to authenticated;
commit;
