-- Orbita — Reprografia conclui impressões e o professor recebe o aviso.
-- Execute uma vez no SQL Editor do banco EXISTENTE, depois de orbita-agenda-avaliacoes.sql.
begin;
do $$ begin
 if to_regclass('public.orbita_avaliacoes') is null or to_regclass('public.orbita_avaliacoes_historico') is null or to_regclass('public.orbita_papeis_usuario') is null then raise exception 'Instale antes o complemento de agenda e avaliações (orbita-agenda-avaliacoes.sql).';end if;
 if not exists(select 1 from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and p.proname='orbita_papel') then raise exception 'Função de perfil orbita_papel ausente.';end if;
end $$;
alter table public.orbita_avaliacoes add column if not exists impressa_em timestamptz, add column if not exists impressa_por uuid references public.usuarios(id);
-- Amplia as ações do histórico sem perder registros anteriores.
do $$ declare c text;begin
 for c in select conname from pg_constraint where conrelid='public.orbita_avaliacoes_historico'::regclass and contype='c' and pg_get_constraintdef(oid) like '%acao%' loop
  execute format('alter table public.orbita_avaliacoes_historico drop constraint %I',c);
 end loop;
end $$;
alter table public.orbita_avaliacoes_historico add constraint orbita_avaliacao_historico_acao check(acao in ('envio','aprovada','recusada','ajustes_solicitados','impressa'));
-- Nova decisão da coordenação invalida a conclusão anterior.
create or replace function public.orbita_impressao_reset() returns trigger language plpgsql set search_path=public,pg_temp as $$
begin
 if new.status is distinct from old.status then new.impressa_em:=null;new.impressa_por:=null;end if;return new;
end $$;
drop trigger if exists orbita_impressao_reset on public.orbita_avaliacoes;
create trigger orbita_impressao_reset before update of status on public.orbita_avaliacoes for each row execute function public.orbita_impressao_reset();
create or replace function public.orbita_concluir_impressao(avaliacao uuid) returns timestamptz language plpgsql security definer set search_path=public,pg_temp as $$
declare e orbita_avaliacoes;a orbita_aulas_agendadas;momento timestamptz:=clock_timestamp();begin
 if auth.uid() is null or public.orbita_papel() is distinct from 'reprografia' then raise exception 'Apenas a Reprografia conclui impressões.';end if;
 select * into e from orbita_avaliacoes where id=avaliacao;
 if not found then raise exception 'Prova não encontrada.';end if;
 select * into a from orbita_aulas_agendadas where id=e.aula_id for update;
 select * into e from orbita_avaliacoes where id=avaliacao for update;
 if not e.enviado or not e.atual or e.status<>'aprovada' or a.situacao<>'ativo' or not a.dia_avaliacao then raise exception 'Somente a versão atual aprovada pode ser concluída.';end if;
 if e.impressa_em is not null then raise exception 'Esta impressão já foi concluída.';end if;
 update orbita_avaliacoes set impressa_em=momento,impressa_por=auth.uid(),atualizado_em=momento where id=avaliacao;
 insert into orbita_avaliacoes_historico(avaliacao_id,autor_id,acao) values(avaliacao,auth.uid(),'impressa');
 return momento;
end $$;
revoke all on function public.orbita_concluir_impressao(uuid) from public,anon;
grant execute on function public.orbita_concluir_impressao(uuid) to authenticated;
notify pgrst,'reload schema';commit;
