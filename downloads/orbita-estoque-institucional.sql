-- Orbita — Estoque Institucional. Execute uma vez no banco EXISTENTE do Orbita.
-- Requer orbita-integracao-2-1.sql. Não exclui materiais nem planejamentos.
begin;
do $$ begin
 if to_regclass('public.usuarios') is null or to_regclass('public.orbita_solicitacoes') is null then
  raise exception 'Este banco não contém as tabelas do Orbita e a integração 2.1. Confirme o projeto antes de instalar.';
 end if;
end $$;
create table public.orbita_estoque_materiais (
 id uuid primary key default gen_random_uuid(),
 nome text not null check(length(trim(nome)) between 1 and 200),
 categoria text not null check(categoria in ('Papelaria','Materiais pedagógicos','Materiais de laboratório','Componentes eletrônicos','Materiais de robótica','Equipamentos','Materiais de limpeza','Outros')),
 codigo text not null check(length(trim(codigo)) between 1 and 80),
 descricao text not null default '' check(length(descricao)<=2000),
 unidade text not null check(length(trim(unidade)) between 1 and 40),
 quantidade numeric(14,3) not null default 0 check(quantidade>=0),
 reservada numeric(14,3) not null default 0 check(reservada>=0 and reservada<=quantidade),
 disponivel numeric(14,3) generated always as (quantidade-reservada) stored,
 minima numeric(14,3) not null default 0 check(minima>=0),
 localizacao text not null check(length(trim(localizacao)) between 1 and 200),
 fornecedor text check(length(fornecedor)<=200),
 situacao text not null default 'ativo' check(situacao in ('ativo','inativo')),
 atualizado_em timestamptz not null default now()
);
grant select on public.orbita_estoque_materiais to authenticated;
grant all on public.orbita_estoque_materiais to service_role;
alter table public.orbita_estoque_materiais enable row level security;
create policy orbita_estoque_select on public.orbita_estoque_materiais for select to authenticated using(public.nac_is_admin() or situacao='ativo');
create unique index orbita_estoque_codigo_idx on public.orbita_estoque_materiais(lower(trim(codigo)));
create table public.orbita_estoque_atendimentos (
 solicitacao_id uuid not null references public.orbita_solicitacoes(id),
 item_indice integer not null check(item_indice>=0),
 material_id uuid not null references public.orbita_estoque_materiais(id),
 quantidade numeric(14,3) not null check(quantidade>0),
 etapa text not null default 'reservada' check(etapa in ('reservada','separada','retirada','cancelada')),
 retirado_por text check(length(retirado_por)<=200),
 atualizado_em timestamptz not null default now(),
 primary key(solicitacao_id,item_indice)
);
grant select on public.orbita_estoque_atendimentos to authenticated;
grant all on public.orbita_estoque_atendimentos to service_role;
alter table public.orbita_estoque_atendimentos enable row level security;
create policy orbita_atendimento_select on public.orbita_estoque_atendimentos for select to authenticated using(exists(select 1 from public.orbita_solicitacoes s where s.id=solicitacao_id));
create index orbita_atendimento_material_idx on public.orbita_estoque_atendimentos(material_id);
create table public.orbita_estoque_movimentacoes (
 id uuid primary key default gen_random_uuid(),
 material_id uuid not null references public.orbita_estoque_materiais(id),
 solicitacao_id uuid references public.orbita_solicitacoes(id),
 autor_id uuid not null references public.usuarios(id),
 tipo text not null check(tipo in ('cadastro','edicao','entrada','ajuste','reserva','separacao','retirada','liberacao','inativacao','reativacao')),
 quantidade numeric(14,3) not null default 0,
 saldo numeric(14,3) not null,
 observacao text not null default '' check(length(observacao)<=2000),
 dados jsonb not null default '{}'::jsonb,
 criado_em timestamptz not null default now()
);
grant select on public.orbita_estoque_movimentacoes to authenticated;
grant all on public.orbita_estoque_movimentacoes to service_role;
alter table public.orbita_estoque_movimentacoes enable row level security;
create policy orbita_movimentacao_select on public.orbita_estoque_movimentacoes for select to authenticated using(public.nac_is_admin());
create index orbita_movimentacao_material_idx on public.orbita_estoque_movimentacoes(material_id,criado_em);

create function public.orbita_salvar_material(dados jsonb, material uuid default null) returns uuid
language plpgsql security definer set search_path=public,pg_temp as $$
declare anterior public.orbita_estoque_materiais; novo public.orbita_estoque_materiais; q numeric; delta numeric; motivo text;
begin
 if auth.uid() is null or not public.nac_is_admin() then raise exception 'Apenas a coordenação pode gerenciar o estoque.'; end if;
 q:=(dados->>'quantidade')::numeric;
 if q is null or q<0 or q<>round(q,3) or (dados->>'minima')::numeric is null or (dados->>'minima')::numeric<0 or (dados->>'minima')::numeric<>round((dados->>'minima')::numeric,3) then raise exception 'Quantidades inválidas: use valores não negativos com até três casas decimais.'; end if;
 if material is not null then
  select * into anterior from orbita_estoque_materiais where id=material for update;
  if not found then raise exception 'Material não encontrado.'; end if;
  if (dados->>'versao')::timestamptz is distinct from anterior.atualizado_em then raise exception 'O material mudou. Atualize antes de salvar.'; end if;
  if q<anterior.reservada then raise exception 'O saldo não pode ser menor que a quantidade reservada.'; end if;
  if dados->>'situacao'='inativo' and anterior.reservada>0 then raise exception 'Cancele ou conclua as reservas antes de desativar.'; end if;
  if anterior.unidade is distinct from trim(dados->>'unidade') and exists(select 1 from orbita_estoque_movimentacoes where material_id=material and quantidade<>0) then raise exception 'A unidade não pode mudar após movimentações de quantidade.'; end if;
  delta:=q-anterior.quantidade;
  motivo:=trim(coalesce(dados->>'motivo',''));
  if delta<>0 and length(motivo)=0 then raise exception 'Informe o motivo do ajuste de saldo.'; end if;
  update orbita_estoque_materiais set nome=trim(dados->>'nome'),categoria=dados->>'categoria',codigo=trim(dados->>'codigo'),descricao=coalesce(dados->>'descricao',''),unidade=trim(dados->>'unidade'),quantidade=q,minima=(dados->>'minima')::numeric,localizacao=trim(dados->>'localizacao'),fornecedor=nullif(trim(dados->>'fornecedor'),''),situacao=dados->>'situacao',atualizado_em=clock_timestamp() where id=material returning * into novo;
 else
  insert into orbita_estoque_materiais(nome,categoria,codigo,descricao,unidade,quantidade,minima,localizacao,fornecedor,situacao)
  values(trim(dados->>'nome'),dados->>'categoria',trim(dados->>'codigo'),coalesce(dados->>'descricao',''),trim(dados->>'unidade'),q,(dados->>'minima')::numeric,trim(dados->>'localizacao'),nullif(trim(dados->>'fornecedor'),''),dados->>'situacao') returning * into novo;
  delta:=q; motivo:='Saldo inicial';
 end if;
 insert into orbita_estoque_movimentacoes(material_id,autor_id,tipo,quantidade,saldo,observacao,dados)
 values(novo.id,auth.uid(),case when material is null then 'cadastro' when delta>0 then 'entrada' when delta<0 then 'ajuste' when anterior.situacao<>novo.situacao then case when novo.situacao='inativo' then 'inativacao' else 'reativacao' end else 'edicao' end,delta,q,coalesce(motivo,''),jsonb_build_object('antes',to_jsonb(anterior),'depois',to_jsonb(novo)));
 return novo.id;
exception when unique_violation then raise exception 'Já existe material com esse código.';
end $$;
revoke all on function public.orbita_salvar_material(jsonb,uuid) from public,anon;
grant execute on function public.orbita_salvar_material(jsonb,uuid) to authenticated;

-- Cancelamentos feitos na janela de devolutiva também liberam o saldo reservado.
create function public.orbita_estoque_status_guard() returns trigger
language plpgsql security definer set search_path=public,pg_temp as $$
declare a record;
begin
 if new.status=old.status then return new; end if;
 if new.categoria='materiais' and new.status in ('aprovada','aprovada_parcialmente') and not exists(select 1 from orbita_estoque_atendimentos where solicitacao_id=new.id and etapa='reservada') then raise exception 'Aprove e reserve os materiais pelo Estoque Institucional.'; end if;
 if new.status='concluida' and exists(select 1 from orbita_estoque_atendimentos where solicitacao_id=new.id and etapa in ('reservada','separada')) then raise exception 'Registre a retirada no Estoque Institucional antes de concluir.'; end if;
 if new.status='em_atendimento' and exists(select 1 from orbita_estoque_atendimentos where solicitacao_id=new.id and etapa='reservada') then raise exception 'Registre a separação no Estoque Institucional.'; end if;
 if new.status='cancelada' then
  for a in select * from orbita_estoque_atendimentos where solicitacao_id=new.id and etapa in ('reservada','separada') order by material_id,item_indice loop
   update orbita_estoque_materiais set reservada=reservada-a.quantidade,atualizado_em=clock_timestamp() where id=a.material_id;
   insert into orbita_estoque_movimentacoes(material_id,solicitacao_id,autor_id,tipo,quantidade,saldo,observacao) select id,new.id,auth.uid(),'liberacao',a.quantidade,quantidade,'Solicitação cancelada' from orbita_estoque_materiais where id=a.material_id;
  end loop;
  update orbita_estoque_atendimentos set etapa='cancelada',atualizado_em=clock_timestamp() where solicitacao_id=new.id and etapa in ('reservada','separada');
 end if;
 return new;
end $$;
revoke all on function public.orbita_estoque_status_guard() from public,anon,authenticated;
create trigger orbita_estoque_status before update of status on public.orbita_solicitacoes for each row execute function public.orbita_estoque_status_guard();

create function public.orbita_atender_estoque(solicitacao uuid, acao text, itens jsonb default '[]'::jsonb, observacao text default '', retirado_por text default '') returns uuid
language plpgsql security definer set search_path=public,pg_temp as $$
declare s public.orbita_solicitacoes; m public.orbita_estoque_materiais; x jsonb; a record; indice integer; q numeric; parcial boolean:=false; situacao text;
begin
 if auth.uid() is null or not public.nac_is_admin() then raise exception 'Apenas a coordenação pode atender solicitações.'; end if;
 if length(coalesce(observacao,''))>2000 or length(coalesce(retirado_por,''))>200 then raise exception 'Observação ou responsável muito longo.'; end if;
 select * into s from orbita_solicitacoes where id=solicitacao for update;
 if not found or s.categoria<>'materiais' then raise exception 'Solicitação de materiais não encontrada.'; end if;
 if acao='aprovar' then
  if s.status<>'pendente' or exists(select 1 from orbita_estoque_atendimentos where solicitacao_id=solicitacao) then raise exception 'Solicitação já atendida ou fora de situação pendente.'; end if;
  if jsonb_typeof(itens) is distinct from 'array' or jsonb_array_length(itens)=0 then raise exception 'Selecione pelo menos um material do estoque.'; end if;
  -- Mesma ordem de bloqueio para todas as solicitações: evita sobre-reservas concorrentes.
  perform 1 from orbita_estoque_materiais where id in(select (value->>'material_id')::uuid from jsonb_array_elements(itens)) order by id for update;
  for x in select value from jsonb_array_elements(itens) loop
   indice:=(x->>'item_indice')::integer; q:=(x->>'quantidade')::numeric;
   if indice is null or indice<0 or indice>=jsonb_array_length(s.itens) or q is null or q<=0 or q<>round(q,3) or q>(s.itens->indice->>'quantidade')::numeric then raise exception 'Quantidade ou item solicitado inválido.'; end if;
   select * into m from orbita_estoque_materiais where id=(x->>'material_id')::uuid;
   if not found or m.situacao<>'ativo' then raise exception 'Material indisponível ou inativo.'; end if;
   if lower(trim(m.unidade))<>lower(trim(s.itens->indice->>'unidade')) then raise exception 'Selecione um material com a mesma unidade solicitada.'; end if;
   if q>m.disponivel then raise exception 'Saldo insuficiente para %: disponível % %.',m.nome,m.disponivel,m.unidade; end if;
   insert into orbita_estoque_atendimentos(solicitacao_id,item_indice,material_id,quantidade) values(solicitacao,indice,m.id,q);
   update orbita_estoque_materiais set reservada=reservada+q,atualizado_em=clock_timestamp() where id=m.id;
   insert into orbita_estoque_movimentacoes(material_id,solicitacao_id,autor_id,tipo,quantidade,saldo,observacao) values(m.id,solicitacao,auth.uid(),'reserva',q,m.quantidade,coalesce(observacao,''));
   parcial:=parcial or q<(s.itens->indice->>'quantidade')::numeric;
  end loop;
  parcial:=parcial or jsonb_array_length(itens)<jsonb_array_length(s.itens);
  situacao:=case when parcial then 'aprovada_parcialmente' else 'aprovada' end;
  perform orbita_responder_solicitacao(solicitacao,situacao,coalesce(observacao,''),s.status);
 elsif acao in ('separar','retirar') then
  if acao='separar' and s.status not in ('aprovada','aprovada_parcialmente') or acao='retirar' and s.status<>'em_atendimento' then raise exception 'Etapa não permitida. Atualize a solicitação.'; end if;
  if acao='retirar' and length(trim(coalesce(retirado_por,'')))=0 then raise exception 'Informe quem retirou os materiais.'; end if;
  if not exists(select 1 from orbita_estoque_atendimentos where solicitacao_id=solicitacao and etapa=case when acao='separar' then 'reservada' else 'separada' end) then raise exception 'Nenhum item reservado para esta etapa.'; end if;
  for a in select * from orbita_estoque_atendimentos where solicitacao_id=solicitacao and etapa=case when acao='separar' then 'reservada' else 'separada' end order by material_id,item_indice for update loop
   update orbita_estoque_materiais set quantidade=quantidade-case when acao='retirar' then a.quantidade else 0 end,reservada=reservada-case when acao='retirar' then a.quantidade else 0 end,atualizado_em=clock_timestamp() where id=a.material_id returning * into m;
   update orbita_estoque_atendimentos set etapa=case when acao='separar' then 'separada' else 'retirada' end,retirado_por=case when acao='retirar' then trim(orbita_atender_estoque.retirado_por) else null end,atualizado_em=clock_timestamp() where solicitacao_id=solicitacao and item_indice=a.item_indice;
   insert into orbita_estoque_movimentacoes(material_id,solicitacao_id,autor_id,tipo,quantidade,saldo,observacao,dados) values(m.id,solicitacao,auth.uid(),case when acao='separar' then 'separacao' else 'retirada' end,a.quantidade,m.quantidade,coalesce(observacao,''),jsonb_build_object('retirado_por',retirado_por));
  end loop;
  perform orbita_responder_solicitacao(solicitacao,case when acao='separar' then 'em_atendimento' else 'concluida' end,coalesce(observacao,''),s.status);
 else raise exception 'Ação de estoque inválida.';
 end if;
 return solicitacao;
end $$;
revoke all on function public.orbita_atender_estoque(uuid,text,jsonb,text,text) from public,anon;
grant execute on function public.orbita_atender_estoque(uuid,text,jsonb,text,text) to authenticated;
notify pgrst,'reload schema';
commit;
