-- Orbita — Períodos letivos por ano.
-- Execute uma vez no SQL Editor do banco existente, depois do Calendário Institucional.
-- A coordenação grava; todos os usuários autenticados consultam seus períodos.
begin;

do $$ begin
  if to_regclass('public.usuarios') is null then
    raise exception 'Tabela public.usuarios não encontrada. Execute no banco do Orbita.';
  end if;
  if not exists (
    select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname = 'nac_is_admin'
  ) then
    raise exception 'Função de coordenação public.nac_is_admin não encontrada.';
  end if;
end $$;

create table public.orbita_periodos_letivos (
  id uuid primary key default gen_random_uuid(),
  ano integer not null check (ano between 2000 and 2100),
  regime text not null check (regime in ('bimestre','trimestre','semestre')),
  numero smallint not null check (numero between 1 and 4),
  data_inicio date not null,
  data_final date not null,
  atualizado_por uuid not null references public.usuarios(id),
  atualizado_em timestamptz not null default now(),
  unique (ano, numero),
  check (data_final >= data_inicio),
  check (extract(year from data_inicio)::integer = ano),
  check (extract(year from data_final)::integer = ano)
);
grant select on public.orbita_periodos_letivos to authenticated;
grant all on public.orbita_periodos_letivos to service_role;
alter table public.orbita_periodos_letivos enable row level security;
create policy orbita_periodos_letivos_select on public.orbita_periodos_letivos
  for select to authenticated using (auth.uid() is not null);
create index orbita_periodos_letivos_datas_idx on public.orbita_periodos_letivos(ano, data_inicio, data_final);

-- Substitui o ano inteiro em uma única transação; uma falha preserva a configuração anterior.
create function public.orbita_salvar_periodos_letivos(ano integer, regime text, periodos jsonb)
returns integer
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  esperado integer;
  item jsonb;
  sequencia integer := 0;
  inicio date;
  fim date;
  anterior date;
begin
  if auth.uid() is null or not public.nac_is_admin() then
    raise exception 'Apenas a coordenação pode configurar os períodos letivos.';
  end if;
  if $1 is null or $1 < 2000 or $1 > 2100 then raise exception 'Ano letivo inválido.'; end if;
  esperado := case $2 when 'bimestre' then 4 when 'trimestre' then 3 when 'semestre' then 2 else null end;
  if esperado is null then raise exception 'Selecione bimestre, trimestre ou semestre.'; end if;
  if jsonb_typeof($3) is distinct from 'array' or jsonb_array_length($3) <> esperado then
    raise exception 'Informe exatamente % períodos letivos.', esperado;
  end if;

  -- Valida tudo antes de apagar ou inserir qualquer linha.
  for item in select value from jsonb_array_elements($3) loop
    sequencia := sequencia + 1;
    if jsonb_typeof(item) is distinct from 'object' then raise exception 'Período letivo inválido.'; end if;
    if item ? 'numero' and (item->>'numero')::integer <> sequencia then
      raise exception 'Os períodos devem estar numerados em sequência.';
    end if;
    inicio := (item->>'data_inicio')::date;
    fim := (item->>'data_final')::date;
    if inicio is null or fim is null or extract(year from inicio)::integer <> $1 or extract(year from fim)::integer <> $1 then
      raise exception 'Todas as datas devem pertencer ao ano letivo informado.';
    end if;
    if fim < inicio then raise exception 'O período % termina antes de começar.', sequencia; end if;
    if anterior is not null and inicio <= anterior then raise exception 'Os períodos letivos não podem se sobrepor.'; end if;
    anterior := fim;
  end loop;

  delete from public.orbita_periodos_letivos where orbita_periodos_letivos.ano = $1;
  sequencia := 0;
  for item in select value from jsonb_array_elements($3) loop
    sequencia := sequencia + 1;
    insert into public.orbita_periodos_letivos(ano,regime,numero,data_inicio,data_final,atualizado_por)
    values ($1,$2,sequencia,(item->>'data_inicio')::date,(item->>'data_final')::date,auth.uid());
  end loop;
  return sequencia;
end $$;
revoke all on function public.orbita_salvar_periodos_letivos(integer,text,jsonb) from public, anon;
grant execute on function public.orbita_salvar_periodos_letivos(integer,text,jsonb) to authenticated;

notify pgrst, 'reload schema';
commit;
