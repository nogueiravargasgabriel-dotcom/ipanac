import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { beforeAll, describe, expect, it } from 'vitest';

// Explicitly opt into the disposable local cluster; never connect to project data.
const enabled = process.env['ORBITA_TEST_PG'] === '/tmp/orbita-pg';
const id = (n: number) => `00000000-0000-0000-0000-${String(n).padStart(12,'0')}`;
function sql(text: string) {
  return execFileSync('psql', ['-h','/tmp/orbita-pg','-p','55439','-U','nobody','-d','postgres','-X','-qAt','-v','ON_ERROR_STOP=1','-c',text], { encoding: 'utf8', stdio: ['pipe','pipe','pipe'] }).trim();
}
function asUser(n: number, query: string) {
  return sql(`begin; set local role authenticated; set local request.jwt.claim.sub = '${id(n)}'; ${query}; commit;`);
}
describe.skipIf(!enabled)('Agenda e avaliações — banco temporário e RBAC', () => {
  beforeAll(() => {
    sql(`drop schema if exists storage cascade; drop schema if exists public cascade; drop schema if exists auth cascade; drop schema if exists extensions cascade; create schema public;
      drop role if exists authenticated; drop role if exists anon; drop role if exists service_role;
      create role authenticated; create role anon; create role service_role; grant usage on schema public to authenticated, anon, service_role; create schema auth; create schema extensions;
      create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
      grant usage on schema auth to authenticated; grant execute on function auth.uid() to authenticated;
      create table public.usuarios(id uuid primary key, usuario text); create table public.turmas(id uuid primary key default gen_random_uuid(), professor_id uuid references usuarios(id), modalidade text, nome text not null default 'Turma',ano_letivo integer);
      create table public.planejamentos(id uuid primary key default gen_random_uuid(), turma_id uuid references turmas(id), titulo text not null default 'Atividade', descricao text, data_prevista date, status text default 'pendente');
      grant select on public.usuarios, public.turmas, public.planejamentos to authenticated;
      create function public.nac_is_admin() returns boolean language sql stable as $$ select auth.uid() = '${id(3)}'::uuid $$;
      alter table usuarios add column role text default 'professor'; insert into usuarios(id,role) values ('${id(1)}','professor'),('${id(2)}','professor'),('${id(3)}','admin'),('${id(4)}','professor');
      insert into turmas(id,professor_id,modalidade,nome,ano_letivo) values ('${id(10)}','${id(1)}','Robotica','Robótica 7A',2026),('${id(20)}','${id(2)}','Maker','Maker 8B',2026);
      insert into planejamentos(id,turma_id) values ('${id(11)}','${id(10)}'),('${id(21)}','${id(20)}');`);
    sql(readFileSync('public/downloads/orbita-integracao-2-1.sql','utf8'));
    sql(`create table turma_dias_aula(id uuid primary key default gen_random_uuid(),turma_id uuid references turmas(id),dia_semana integer not null,horario text,ativo boolean default true,unique(turma_id,dia_semana));
      alter table planejamentos enable row level security; create policy old_plans on planejamentos for all to authenticated using(true) with check(true); grant select,insert,update,delete on turmas,turma_dias_aula to authenticated; alter table turmas enable row level security; alter table turma_dias_aula enable row level security;
      create policy old_turmas_all on turmas for all to authenticated using(true) with check(true); create policy old_grade_all on turma_dias_aula for all to authenticated using(true) with check(true);
      create schema storage; grant usage on schema storage to authenticated,anon;
      create table storage.buckets(id text primary key,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);
      create table storage.objects(id uuid primary key default gen_random_uuid(),bucket_id text references storage.buckets(id),name text,owner_id text,metadata jsonb,unique(bucket_id,name));
      grant select,insert,update,delete on storage.buckets,storage.objects to authenticated; grant select on storage.objects to anon;
      alter table storage.buckets enable row level security;alter table storage.objects enable row level security;
      create policy legacy_storage on storage.objects for all to authenticated using(true) with check(true);
      create policy legacy_buckets on storage.buckets for all to authenticated using(true) with check(true);`);
    sql(readFileSync('public/downloads/orbita-calendario-institucional.sql','utf8'));
    sql(readFileSync('public/downloads/orbita-agenda-avaliacoes.sql','utf8'));
    sql(readFileSync('public/downloads/orbita-correcao-perfil-reprografia.sql','utf8'));
    sql(readFileSync('public/downloads/orbita-correcao-perfil-reprografia.sql','utf8'));
    sql(readFileSync('public/downloads/orbita-impressao-reprografia.sql','utf8'));
    asUser(3,"insert into storage.buckets values ('orbita-avaliacoes','orbita-avaliacoes',false,10485760,array['application/vnd.openxmlformats-officedocument.wordprocessingml.document'])");
  });
  let seq=0;
  const newLesson = (professor=1,turma=10,exam=true) => asUser(3,`select orbita_salvar_aula('${JSON.stringify({turma_id:id(turma),professor_id:id(professor),data_aula:'2026-12-10',horario_inicio:`${String(8+seq++).padStart(2,'0')}:00`,horario_fim:'23:00',titulo:'Avaliação',dia_avaliacao:exam,situacao:'ativo'})}'::jsonb,null)`);
  const prepare=(aula: string,user=1)=>JSON.parse(asUser(user,`select row_to_json(e) from orbita_preparar_prova('${aula}','prova.docx',123) e`)) as {id:string;caminho:string;atualizado_em:string};
  const upload=(e:{caminho:string},user=1)=>asUser(user,`insert into storage.objects(bucket_id,name,owner_id,metadata) values('orbita-avaliacoes','${e.caminho}','${id(user)}','{"size":123,"mimetype":"application/vnd.openxmlformats-officedocument.wordprocessingml.document"}')`);
  const finish=(e:{id:string},user=1)=>asUser(user,`select orbita_finalizar_prova('${e.id}')`);
  const version=(e:{id:string})=>sql(`select atualizado_em::text from orbita_avaliacoes where id='${e.id}'`);
  const decide=(e:{id:string},status='aprovada',reason='',user=3)=>asUser(user,`select orbita_decidir_prova('${e.id}','${status}','${reason}','${version(e)}')`);
  it('extraclasse sem professor ou grade regular pode ser cadastrada',()=>{
    asUser(3,"insert into turmas(nome,ano_letivo,extraclasse) values('Oficina livre',2026,true)");
    expect(sql("select professor_id is null and extraclasse from turmas where nome='Oficina livre'")).toBe('t');
  });
  it('professor só consulta seus vínculos e não modifica a grade da coordenação',()=>{
    expect(asUser(1,'select count(*) from turmas')).toBe('1');
    asUser(3,`insert into turma_dias_aula(turma_id,dia_semana,horario) values('${id(10)}',4,'14:00 - 15:00')`);
    expect(()=>asUser(1,`insert into turma_dias_aula(turma_id,dia_semana) values('${id(10)}',3)`)).toThrow(/row-level security/);
    expect(asUser(1,`update turmas set nome='Fraude' where id='${id(20)}' returning id`)).toBe('');
  });
  it('somente coordenação cadastra aulas e professor designado pode consultar',()=>{
    const a=newLesson();expect(asUser(1,`select count(*) from orbita_aulas_agendadas where id='${a}'`)).toBe('1');expect(asUser(2,`select count(*) from orbita_aulas_agendadas where id='${a}'`)).toBe('0');
    expect(()=>asUser(1,`select orbita_salvar_aula('{}',null)`)).toThrow(/Apenas a coordenação/);
  });
  it('upload só na avaliação do próprio professor e metadados precisam existir',()=>{
    const a=newLesson();expect(()=>prepare(a,2)).toThrow(/sua aula/);const e=prepare(a);expect(()=>finish(e)).toThrow(/Arquivo DOCX ausente/);upload(e);finish(e);
    expect(asUser(1,`select status from orbita_avaliacoes where id='${e.id}'`)).toBe('pendente');expect(asUser(2,`select count(*) from orbita_avaliacoes where id='${e.id}'`)).toBe('0');
    expect(()=>prepare(newLesson(1,10,false))).toThrow(/Dia de Avaliação/);
  });
  it('somente coordenação aprova e rejeição exige devolutiva',()=>{
    const e=prepare(newLesson());upload(e);finish(e);expect(()=>decide(e,'aprovada','',1)).toThrow(/Apenas a coordenação/);expect(()=>decide(e,'recusada')).toThrow(/devolutiva/);decide(e,'ajustes_solicitados','Revisar questões');
    expect(sql(`select status||':'||devolutiva from orbita_avaliacoes where id='${e.id}'`)).toBe('ajustes_solicitados:Revisar questões');
  });
  it('reprografia vê e baixa somente a versão atual aprovada; novo envio revoga acesso',()=>{
    asUser(3,`select orbita_definir_reprografia('${id(4)}',true)`);const a=newLesson();const e=prepare(a);upload(e);finish(e);
    expect(asUser(4,`select count(*) from orbita_avaliacoes where aula_id='${a}'`)).toBe('0');expect(asUser(4,`select count(*) from storage.objects where name='${e.caminho}'`)).toBe('0');decide(e);
    expect(asUser(4,`select count(*) from orbita_avaliacoes where aula_id='${a}'`)).toBe('1');expect(asUser(4,`select count(*) from storage.objects where name='${e.caminho}'`)).toBe('1');
    const newer=prepare(a);upload(newer);finish(newer);expect(asUser(4,`select count(*) from orbita_avaliacoes where aula_id='${a}'`)).toBe('0');expect(asUser(4,`select count(*) from storage.objects where name='${e.caminho}'`)).toBe('0');
    expect(sql(`select status from orbita_avaliacoes where id='${newer.id}'`)).toBe('pendente');expect(sql(`select count(*) from orbita_avaliacoes_historico where avaliacao_id='${e.id}'`)).toBe('2');
  });
  it('coordenação altera e remove o perfil mesmo com uma coluna usuario na conta',()=>{
    asUser(3,`select orbita_definir_reprografia(usuario => '${id(4)}', ativo => true)`);
    expect(asUser(4,'select orbita_papel()')).toBe('reprografia');
    asUser(3,`select orbita_definir_reprografia(usuario => '${id(4)}', ativo => true)`);
    expect(sql(`select count(*) from orbita_papeis_usuario where usuario_id='${id(4)}'`)).toBe('1');
    asUser(3,`select orbita_definir_reprografia(usuario => '${id(4)}', ativo => false)`);
    expect(asUser(4,'select orbita_papel()')).toBe('professor');
    asUser(3,`select orbita_definir_reprografia('${id(4)}',true)`);
  });
  it('a troca de perfil preserva a autorização da coordenação e os vínculos de docência',()=>{
    expect(()=>asUser(1,`select orbita_definir_reprografia('${id(4)}',false)`)).toThrow(/Apenas a coordenação/);
    expect(()=>asUser(3,`select orbita_definir_reprografia('${id(1)}',true)`)).toThrow(/Remova os vínculos/);
    expect(sql(`select count(*) from orbita_papeis_usuario where usuario_id='${id(1)}'`)).toBe('0');
  });
  it('reprografia não acessa turmas, planejamentos ou cadastro de aulas',()=>{
    expect(asUser(4,'select count(*) from turmas')).toBe('0');expect(asUser(4,'select count(*) from planejamentos')).toBe('0');expect(()=>asUser(4,`select orbita_salvar_aula('{}',null)`)).toThrow(/Apenas a coordenação/);expect(()=>asUser(1,`select orbita_definir_reprografia('${id(2)}',true)`)).toThrow(/Apenas a coordenação/);
  });
  it('provas são imutáveis e bucket não pode virar público',()=>{
    const e=prepare(newLesson());upload(e);finish(e);expect(asUser(1,`update storage.objects set name='troca.docx' where name='${e.caminho}' returning id`)).toBe('');expect(asUser(1,`delete from storage.objects where name='${e.caminho}' returning id`)).toBe('');expect(()=>asUser(3,"update storage.buckets set public=true where id='orbita-avaliacoes'")).toThrow(/row-level security/);
  });
  it('importação grava turmas, grades e aulas atomicamente',()=>{
    const data={turmas:[{nome:'Turma importada',ano_letivo:2026,extraclasse:true}],grades:[{turma:'Turma importada',dia_semana:1,horario:'14:00 - 15:00'}],aulas:[{turma:'Turma importada',professor_id:id(1),data_aula:'2026-12-14',horario_inicio:'14:00',horario_fim:'15:00',titulo:'Oficina',dia_avaliacao:true}]};
    expect(JSON.parse(asUser(3,`select orbita_importar_grade('${JSON.stringify(data)}')`))).toEqual({turmas:1,grades:1,aulas:1});
    expect(sql("select extraclasse from turmas where nome='Turma importada'")).toBe('t');
    const bad={...data,turmas:[{nome:'Não deve existir',ano_letivo:2026}],grades:[{turma:'Não deve existir',dia_semana:9,horario:'14:00 - 15:00'}],aulas:[]};
    expect(()=>asUser(3,`select orbita_importar_grade('${JSON.stringify(bad)}')`)).toThrow(/Grade semanal/);expect(sql("select count(*) from turmas where nome='Não deve existir'")).toBe('0');
  });
  it('somente a Reprografia conclui a impressão da versão aprovada e o professor vê pronta',()=>{
    asUser(3,`select orbita_definir_reprografia('${id(4)}',true)`);const e=prepare(newLesson());upload(e);finish(e);
    expect(()=>asUser(4,`select orbita_concluir_impressao('${e.id}')`)).toThrow(/versão atual aprovada/);decide(e);
    expect(()=>asUser(1,`select orbita_concluir_impressao('${e.id}')`)).toThrow(/Apenas a Reprografia/);expect(()=>asUser(3,`select orbita_concluir_impressao('${e.id}')`)).toThrow(/Apenas a Reprografia/);
    asUser(4,`select orbita_concluir_impressao('${e.id}')`);expect(asUser(1,`select impressa_em is not null from orbita_avaliacoes where id='${e.id}'`)).toBe('t');
    expect(()=>asUser(4,`select orbita_concluir_impressao('${e.id}')`)).toThrow(/já foi concluída/);expect(sql(`select count(*) from orbita_avaliacoes_historico where avaliacao_id='${e.id}' and acao='impressa'`)).toBe('1');
    expect(()=>asUser(4,`update orbita_avaliacoes set impressa_em=null where id='${e.id}'`)).toThrow(/permission denied/);
  });
  it('nova decisão da coordenação desfaz a conclusão da impressão',()=>{
    const e=prepare(newLesson());upload(e);finish(e);decide(e);asUser(4,`select orbita_concluir_impressao('${e.id}')`);decide(e,'ajustes_solicitados','Trocar questão 3');
    expect(sql(`select impressa_em is null from orbita_avaliacoes where id='${e.id}'`)).toBe('t');
  });
});
