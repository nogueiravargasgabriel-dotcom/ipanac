-- Orbita — Calendário Institucional.
-- Execute uma vez no SQL Editor do banco EXISTENTE, após as integrações anteriores.
-- Não apaga planejamentos: as datas bloqueadas continuam visíveis e os totais são recalculados.
begin;

create table public.orbita_calendario_eventos (
 id uuid primary key default gen_random_uuid(),
 nome text not null check (length(trim(nome)) between 1 and 200),
 data_inicio date not null,
 data_final date not null,
 categoria text not null check (categoria in ('feriado_nacional','feriado_estadual','feriado_municipal','recesso','ferias','formacao_pedagogica','evento_institucional','sem_atividades','suspensao')),
 descricao text not null default '',
 abrangencia text not null check (abrangencia in ('institucional','turmas','modalidades')),
 turma_ids uuid[] not null default '{}',
 modalidades text[] not null default '{}',
 bloqueia_aulas boolean generated always as (categoria in ('feriado_nacional','feriado_estadual','feriado_municipal','recesso','ferias','sem_atividades','suspensao')) stored,
 situacao text not null default 'ativo' check (situacao in ('ativo','cancelado')),
 criado_por uuid not null references public.usuarios(id),
 criado_em timestamptz not null default now(),
 atualizado_em timestamptz not null default now(),
 check (data_final >= data_inicio),
 check ((abrangencia = 'institucional' and cardinality(turma_ids) = 0 and cardinality(modalidades) = 0)
   or (abrangencia = 'turmas' and cardinality(turma_ids) > 0 and cardinality(modalidades) = 0)
   or (abrangencia = 'modalidades' and cardinality(modalidades) > 0 and cardinality(turma_ids) = 0))
);
grant select on public.orbita_calendario_eventos to authenticated;
grant all on public.orbita_calendario_eventos to service_role;
alter table public.orbita_calendario_eventos enable row level security;
create policy orbita_calendario_select on public.orbita_calendario_eventos
 for select to authenticated using (auth.uid() is not null);

create table public.orbita_calendario_historico (
 id uuid primary key default gen_random_uuid(),
 evento_id uuid not null references public.orbita_calendario_eventos(id) on delete cascade,
 autor_id uuid not null references public.usuarios(id),
 acao text not null check (acao in ('cadastro','edicao','cancelamento','reativacao')),
 dados jsonb not null,
 criado_em timestamptz not null default now()
);
grant select on public.orbita_calendario_historico to authenticated;
grant all on public.orbita_calendario_historico to service_role;
alter table public.orbita_calendario_historico enable row level security;
create policy orbita_calendario_historico_select on public.orbita_calendario_historico
 for select to authenticated using (exists (
  select 1 from public.orbita_calendario_eventos e where e.id = evento_id
 ));
create index orbita_calendario_periodo_idx on public.orbita_calendario_eventos(data_inicio,data_final);
create index orbita_calendario_historico_evento_idx on public.orbita_calendario_historico(evento_id,criado_em);

create function public.orbita_salvar_evento_calendario(dados jsonb, evento uuid default null)
returns uuid language plpgsql security definer set search_path = public, pg_temp as $$
declare
 registro public.orbita_calendario_eventos;
 classes uuid[];
 grupos text[];
 acao text;
begin
 if auth.uid() is null or not public.nac_is_admin() then
  raise exception 'Apenas a coordenação pode alterar o Calendário Institucional.';
 end if;
 if coalesce(length(trim(dados->>'nome')),0) = 0 or length(trim(dados->>'nome')) > 200 then
  raise exception 'Informe o nome do evento com até 200 caracteres.';
 end if;
 if nullif(dados->>'data_inicio','') is null or nullif(dados->>'data_final','') is null
   or (dados->>'data_inicio')::date > (dados->>'data_final')::date then
  raise exception 'Informe um período válido.';
 end if;
 if dados->>'categoria' not in ('feriado_nacional','feriado_estadual','feriado_municipal','recesso','ferias','formacao_pedagogica','evento_institucional','sem_atividades','suspensao') then
  raise exception 'Categoria inválida.';
 end if;
 if dados->>'abrangencia' not in ('institucional','turmas','modalidades') then
  raise exception 'Abrangência inválida.';
 end if;
 if dados->>'abrangencia' = 'turmas' then
  if jsonb_typeof(dados->'turma_ids') is distinct from 'array' then raise exception 'Selecione ao menos uma turma.'; end if;
  select coalesce(array_agg(distinct value::uuid),'{}'::uuid[]) into classes from jsonb_array_elements_text(dados->'turma_ids');
  if cardinality(classes) = 0 then raise exception 'Selecione ao menos uma turma.'; end if;
  if exists (select 1 from unnest(classes) item where not exists (select 1 from public.turmas t where t.id = item)) then
   raise exception 'Uma das turmas selecionadas não existe.';
  end if;
 end if;
 if dados->>'abrangencia' = 'modalidades' then
  if jsonb_typeof(dados->'modalidades') is distinct from 'array' then raise exception 'Selecione ao menos uma modalidade.'; end if;
  select coalesce(array_agg(distinct trim(value)),'{}'::text[]) into grupos from jsonb_array_elements_text(dados->'modalidades') where length(trim(value)) > 0;
  if cardinality(grupos) = 0 then raise exception 'Selecione ao menos uma modalidade.'; end if;
 end if;
 if evento is null then
  insert into public.orbita_calendario_eventos(nome,data_inicio,data_final,categoria,descricao,abrangencia,turma_ids,modalidades,situacao,criado_por)
  values (trim(dados->>'nome'),(dados->>'data_inicio')::date,(dados->>'data_final')::date,dados->>'categoria',coalesce(trim(dados->>'descricao'),''),dados->>'abrangencia',coalesce(classes,'{}'::uuid[]),coalesce(grupos,'{}'::text[]),'ativo',auth.uid())
  returning * into registro;
  acao := 'cadastro';
 else
  update public.orbita_calendario_eventos set nome=trim(dados->>'nome'),data_inicio=(dados->>'data_inicio')::date,data_final=(dados->>'data_final')::date,
   categoria=dados->>'categoria',descricao=coalesce(trim(dados->>'descricao'),''),abrangencia=dados->>'abrangencia',
   turma_ids=coalesce(classes,'{}'::uuid[]),modalidades=coalesce(grupos,'{}'::text[]),atualizado_em=now()
  where id=evento returning * into registro;
  if not found then raise exception 'Evento não encontrado.'; end if;
  acao := 'edicao';
 end if;
 insert into public.orbita_calendario_historico(evento_id,autor_id,acao,dados) values (registro.id,auth.uid(),acao,to_jsonb(registro));
 return registro.id;
end $$;
revoke all on function public.orbita_salvar_evento_calendario(jsonb,uuid) from public, anon;
grant execute on function public.orbita_salvar_evento_calendario(jsonb,uuid) to authenticated;

create function public.orbita_situacao_evento_calendario(evento uuid, situacao text)
returns uuid language plpgsql security definer set search_path = public, pg_temp as $$
declare registro public.orbita_calendario_eventos;
begin
 if auth.uid() is null or not public.nac_is_admin() then raise exception 'Apenas a coordenação pode alterar o evento.'; end if;
 if situacao not in ('ativo','cancelado') then raise exception 'Situação inválida.'; end if;
 update public.orbita_calendario_eventos set situacao=orbita_situacao_evento_calendario.situacao,atualizado_em=now() where id=evento returning * into registro;
 if not found then raise exception 'Evento não encontrado.'; end if;
 insert into public.orbita_calendario_historico(evento_id,autor_id,acao,dados)
 values (evento,auth.uid(),case when situacao='cancelado' then 'cancelamento' else 'reativacao' end,to_jsonb(registro));
 return evento;
end $$;
revoke all on function public.orbita_situacao_evento_calendario(uuid,text) from public, anon;
grant execute on function public.orbita_situacao_evento_calendario(uuid,text) to authenticated;

-- Também protege importações e chamadas diretas, não apenas o formulário da tela.
create function public.orbita_validar_planejamento_calendario()
returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
declare motivos text;
begin
 select string_agg(e.nome, ', ' order by e.nome) into motivos
 from public.orbita_calendario_eventos e join public.turmas t on t.id = new.turma_id
 where e.situacao='ativo' and e.bloqueia_aulas and new.data_prevista between e.data_inicio and e.data_final
 and (e.abrangencia='institucional' or (e.abrangencia='turmas' and new.turma_id=any(e.turma_ids))
   or (e.abrangencia='modalidades' and t.modalidade=any(e.modalidades)));
 if motivos is not null then raise exception 'Data bloqueada pelo Calendário Institucional: %',motivos; end if;
 return new;
end $$;
drop trigger if exists orbita_validar_planejamento_calendario on public.planejamentos;
create trigger orbita_validar_planejamento_calendario
 before insert or update of turma_id,data_prevista,status on public.planejamentos
 for each row execute function public.orbita_validar_planejamento_calendario();

notify pgrst, 'reload schema';
commit;
