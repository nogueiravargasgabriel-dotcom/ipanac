-- Orbita: execute este arquivo uma vez no SQL Editor do banco EXISTENTE.
-- Não altera usuarios, turmas, planejamentos ou suas políticas.
begin;
create extension if not exists btree_gist with schema extensions;
create table public.orbita_solicitacoes (
 id uuid primary key default gen_random_uuid(),
 planejamento_id uuid not null references public.planejamentos(id),
 solicitante_id uuid not null references public.usuarios(id),
 categoria text not null check (categoria in ('materiais','espaco')),
 data_utilizacao date not null,
 justificativa text,
 itens jsonb not null default '[]'::jsonb,
 espaco text,
 horario_inicio time,
 horario_fim time,
 participantes integer,
 descricao text,
 necessidades_adicionais text,
 status text not null default 'pendente' check (status in ('pendente','aprovada','aprovada_parcialmente','recusada','ajustes_solicitados','cancelada','em_atendimento','concluida')),
 devolutiva text not null default '',
 criado_em timestamptz not null default now(),
 atualizado_em timestamptz not null default now(),
 check (coalesce((categoria = 'materiais' and length(trim(justificativa)) > 0 and jsonb_typeof(itens) = 'array' and jsonb_array_length(itens) > 0)
 or (categoria = 'espaco' and length(trim(espaco)) > 0 and horario_fim > horario_inicio and participantes > 0), false)),
 exclude using gist (
 lower(trim(espaco)) with =,
 tsrange(data_utilizacao + horario_inicio, data_utilizacao + horario_fim, '[)') with &&
 ) where (categoria = 'espaco' and status in ('aprovada','aprovada_parcialmente','em_atendimento','concluida'))
);
grant select on public.orbita_solicitacoes to authenticated;
grant all on public.orbita_solicitacoes to service_role;
alter table public.orbita_solicitacoes enable row level security;
create policy orbita_solicitacoes_select on public.orbita_solicitacoes for select to authenticated using (
 public.nac_is_admin() or exists (
 select 1 from public.planejamentos p join public.turmas t on t.id = p.turma_id
 where p.id = planejamento_id and t.professor_id = auth.uid()
 ));
create table public.orbita_solicitacoes_historico (
 id uuid primary key default gen_random_uuid(),
 solicitacao_id uuid not null references public.orbita_solicitacoes(id),
 autor_id uuid not null references public.usuarios(id),
 status text not null,
 devolutiva text not null default '',
 criado_em timestamptz not null default now()
);
grant select on public.orbita_solicitacoes_historico to authenticated;
grant all on public.orbita_solicitacoes_historico to service_role;
alter table public.orbita_solicitacoes_historico enable row level security;
create policy orbita_historico_select on public.orbita_solicitacoes_historico for select to authenticated using (
 exists (select 1 from public.orbita_solicitacoes s where s.id = solicitacao_id)
);
create index orbita_solicitacoes_planejamento_idx on public.orbita_solicitacoes(planejamento_id);
create index orbita_historico_solicitacao_idx on public.orbita_solicitacoes_historico(solicitacao_id, criado_em);

create function public.orbita_enviar_solicitacao(dados jsonb) returns uuid
language plpgsql security definer set search_path = public, pg_temp as $$
declare novo_id uuid; item jsonb;
begin
 if auth.uid() is null then raise exception 'Entre na sua conta.'; end if;
 if not exists (
 select 1 from public.planejamentos p join public.turmas t on t.id = p.turma_id
 where p.id = (dados->>'planejamento_id')::uuid
 and (t.professor_id = auth.uid() or public.nac_is_admin())
 ) then raise exception 'Planejamento não autorizado.'; end if;
 if dados->>'categoria' = 'materiais' then
  if jsonb_typeof(dados->'itens') is distinct from 'array' then raise exception 'Informe os itens.'; end if;
  for item in select * from jsonb_array_elements(dados->'itens') loop
   if coalesce(length(trim(item->>'nome')),0) = 0 or coalesce(length(trim(item->>'unidade')),0) = 0
    or coalesce((item->>'quantidade')::numeric,0) <= 0
    or (item->>'quantidade')::numeric <> trunc((item->>'quantidade')::numeric)
   then raise exception 'Item inválido: nome, quantidade inteira positiva e unidade são obrigatórios.'; end if;
  end loop;
 end if;
 insert into public.orbita_solicitacoes(planejamento_id,solicitante_id,categoria,data_utilizacao,justificativa,itens,espaco,horario_inicio,horario_fim,participantes,descricao,necessidades_adicionais)
 values ((dados->>'planejamento_id')::uuid,auth.uid(),dados->>'categoria',(dados->>'data_utilizacao')::date,
 dados->>'justificativa',coalesce(dados->'itens','[]'::jsonb),nullif(trim(dados->>'espaco'),''),
 (dados->>'horario_inicio')::time,(dados->>'horario_fim')::time,(dados->>'participantes')::integer,
 dados->>'descricao',dados->>'necessidades_adicionais') returning id into novo_id;
 insert into public.orbita_solicitacoes_historico(solicitacao_id,autor_id,status) values (novo_id,auth.uid(),'pendente');
 return novo_id;
end $$;
revoke all on function public.orbita_enviar_solicitacao(jsonb) from public, anon;
grant execute on function public.orbita_enviar_solicitacao(jsonb) to authenticated;

create function public.orbita_responder_solicitacao(solicitacao uuid, situacao text, resposta text, status_anterior text) returns uuid
language plpgsql security definer set search_path = public, pg_temp as $$
declare atual public.orbita_solicitacoes;
begin
 if auth.uid() is null or not public.nac_is_admin() then raise exception 'Apenas a coordenação pode responder.'; end if;
 select * into atual from public.orbita_solicitacoes where id = solicitacao for update;
 if not found then raise exception 'Solicitação não encontrada.'; end if;
 if atual.status <> status_anterior then raise exception 'A solicitação mudou. Atualize antes de responder.'; end if;
 if not (
 (atual.status = 'pendente' and situacao in ('aprovada','aprovada_parcialmente','recusada','ajustes_solicitados','cancelada')) or
 (atual.status = 'ajustes_solicitados' and situacao in ('pendente','cancelada')) or
 (atual.status in ('aprovada','aprovada_parcialmente') and situacao in ('em_atendimento','concluida','cancelada')) or
 (atual.status = 'em_atendimento' and situacao in ('concluida','cancelada'))
 ) then raise exception 'Mudança de situação não permitida.'; end if;
 if situacao in ('recusada','ajustes_solicitados','aprovada_parcialmente') and coalesce(length(trim(resposta)),0) = 0
 then raise exception 'Informe a devolutiva.'; end if;
 update public.orbita_solicitacoes set status = situacao, devolutiva = coalesce(trim(resposta),''), atualizado_em = now() where id = solicitacao;
 insert into public.orbita_solicitacoes_historico(solicitacao_id,autor_id,status,devolutiva) values (solicitacao,auth.uid(),situacao,coalesce(trim(resposta),''));
 return solicitacao;
exception when exclusion_violation then raise exception 'O espaço já está reservado nesse horário. Revise a reserva antes de aprovar.';
end $$;
revoke all on function public.orbita_responder_solicitacao(uuid,text,text,text) from public, anon;
grant execute on function public.orbita_responder_solicitacao(uuid,text,text,text) to authenticated;
commit;
