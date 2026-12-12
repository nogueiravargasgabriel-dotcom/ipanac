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
const materials = (plan = 11) => JSON.stringify({ planejamento_id: id(plan), categoria: 'materiais', data_utilizacao: '2026-12-10', justificativa: 'Construção de protótipos', itens: [{ nome: 'Papel cartão', quantidade: 30, unidade: 'unidades' }] });
const space = (start: string, end: string) => JSON.stringify({ planejamento_id: id(11), categoria: 'espaco', data_utilizacao: '2026-12-10', espaco: 'Sala maker', horario_inicio: start, horario_fim: end, participantes: 25 });
function send(n: number, data: string) { return asUser(n, `select public.orbita_enviar_solicitacao('${data}'::jsonb)`); }
function reply(n: number, request: string, status: string, reason = '', previous = 'pendente') {
  return asUser(n, `select public.orbita_responder_solicitacao('${request}','${status}','${reason}','${previous}')`);
}
describe.skipIf(!enabled)('Solicitações — banco temporário e permissões reais', () => {
  beforeAll(() => {
    sql(`drop schema if exists storage cascade; drop schema if exists public cascade; drop schema if exists auth cascade; drop schema if exists extensions cascade; create schema public;
      drop role if exists authenticated; drop role if exists anon; drop role if exists service_role;
      create role authenticated; create role anon; create role service_role; grant usage on schema public to authenticated, anon, service_role; create schema auth; create schema extensions;
      create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
      grant usage on schema auth to authenticated; grant execute on function auth.uid() to authenticated;
      create table public.usuarios(id uuid primary key); create table public.turmas(id uuid primary key, professor_id uuid references usuarios(id), modalidade text);
      create table public.planejamentos(id uuid primary key default gen_random_uuid(), turma_id uuid references turmas(id), titulo text not null default 'Atividade', descricao text, data_prevista date, status text default 'pendente');
      grant select on public.usuarios, public.turmas, public.planejamentos to authenticated;
      create function public.nac_is_admin() returns boolean language sql stable as $$ select auth.uid() = '${id(3)}'::uuid $$;
      insert into usuarios values ('${id(1)}'),('${id(2)}'),('${id(3)}');
      insert into turmas values ('${id(10)}','${id(1)}','Robotica'),('${id(20)}','${id(2)}','Maker');
      insert into planejamentos(id,turma_id) values ('${id(11)}','${id(10)}'),('${id(21)}','${id(20)}');`);
    sql(readFileSync('public/downloads/orbita-integracao-2-1.sql','utf8'));
    sql(readFileSync('public/downloads/orbita-planejamento-materiais.sql','utf8'));
    sql(readFileSync('public/downloads/orbita-calendario-institucional.sql','utf8'));
    sql(readFileSync('public/downloads/orbita-periodos-letivos.sql','utf8'));
  });
  it('professor envia 30 unidades vinculadas ao próprio planejamento', () => {
    const request = send(1,materials());
    expect(asUser(1,`select itens->0->>'quantidade' from orbita_solicitacoes where id='${request}'`)).toBe('30');
    expect(asUser(2,`select count(*) from orbita_solicitacoes where id='${request}'`)).toBe('0');
    expect(asUser(2,`select count(*) from orbita_solicitacoes_historico where solicitacao_id='${request}'`)).toBe('0');
  });
  it('impede solicitar recursos para a turma de outro professor', () => {
    expect(() => send(1, materials(21))).toThrow(/Planejamento não autorizado/);
  });
  it('somente coordenação responde e histórico é gravado junto', () => {
    const request = send(1,materials());
    expect(() => reply(1,request,'aprovada')).toThrow(/Apenas a coordenação/);
    reply(3,request,'aprovada','Disponível');
    expect(asUser(1,`select status || ':' || devolutiva from orbita_solicitacoes where id='${request}'`)).toBe('aprovada:Disponível');
    expect(asUser(1,`select count(*) from orbita_solicitacoes_historico where solicitacao_id='${request}'`)).toBe('2');
  });
  it('recusa exige motivo e rejeita uma resposta desatualizada', () => {
    const request = send(1,materials());
    expect(() => reply(3,request,'recusada')).toThrow(/Informe a devolutiva/);
    reply(3,request,'recusada','Material indisponível');
    expect(() => reply(3,request,'aprovada')).toThrow(/A solicitação mudou/);
    expect(asUser(1,`select status from orbita_solicitacoes where id='${request}'`)).toBe('recusada');
  });
  it('reservas sobrepostas não podem ser aprovadas, mas consecutivas podem', () => {
    const first = send(1,space('14:00','15:00'));
    const conflict = send(1,space('14:30','15:30'));
    const consecutive = send(1,space('15:00','16:00'));
    reply(3,first,'aprovada');
    expect(() => reply(3,conflict,'aprovada')).toThrow(/já está reservado/);
    reply(3,consecutive,'aprovada');
    expect(asUser(1,`select status from orbita_solicitacoes where id='${conflict}'`)).toBe('pendente');
  });
  it('bloqueia quantidade zero, campos ausentes e escrita direta', () => {
    expect(() => send(1,materials().replace('30','0'))).toThrow();
    expect(() => send(1,JSON.stringify({ planejamento_id: id(11), categoria: 'espaco', data_utilizacao: '2026-12-10' }))).toThrow();
    expect(() => asUser(1,"update orbita_solicitacoes set status='aprovada'")).toThrow();
    expect(() => sql('set role anon; select * from orbita_solicitacoes')).toThrow();
  });
  const newPlan = (classId = 10) => JSON.stringify({ turma_id: id(classId), titulo: 'Planejamento integrado', data_prevista: '2026-12-10', status: 'aprovada' });
  const createPlan = (user: number, classId = 10, request: string | null = materials()) => asUser(user, `select public.orbita_criar_planejamento('${newPlan(classId)}'::jsonb,${request === null ? 'null' : `'${request}'::jsonb`})`);
  it('professor cria planejamento e materiais da própria turma juntos e pendentes', () => {
    const plan = createPlan(1);
    expect(sql(`select turma_id || ':' || status from planejamentos where id='${plan}'`)).toBe(`${id(10)}:pendente`);
    expect(asUser(1,`select itens->0->>'quantidade' from orbita_solicitacoes where planejamento_id='${plan}'`)).toBe('30');
    expect(asUser(1,`select count(*) from orbita_solicitacoes_historico h join orbita_solicitacoes s on s.id=h.solicitacao_id where s.planejamento_id='${plan}'`)).toBe('1');
  });
  it('professor não cria planejamento em turma de outro titular', () => {
    expect(() => createPlan(1,20)).toThrow(/não tem permissão/);
  });
  it('falha no pedido desfaz também a criação do planejamento', () => {
    const before = sql('select count(*) from planejamentos');
    expect(() => createPlan(1,10,materials().replace('30','0'))).toThrow(/Item inválido/);
    expect(sql('select count(*) from planejamentos')).toBe(before);
  });
  it('pedido é opcional e admin pode planejar qualquer turma', () => {
    const plan = createPlan(3,20,null);
    expect(sql(`select turma_id from planejamentos where id='${plan}'`)).toBe(id(20));
    expect(sql(`select count(*) from orbita_solicitacoes where planejamento_id='${plan}'`)).toBe('0');
  });
  it('anônimo não cria planejamentos', () => {
    expect(() => sql(`set role anon; select public.orbita_criar_planejamento('${newPlan()}'::jsonb,null)`)).toThrow(/permission denied/);
  });

  const calendarEvent = (overrides: Record<string, unknown> = {}) => JSON.stringify({
    nome:'Feriado municipal',data_inicio:'2026-04-06',data_final:'2026-04-06',categoria:'feriado_municipal',
    descricao:'',abrangencia:'institucional',turma_ids:[],modalidades:[],...overrides
  });
  const saveEvent = (user: number, data: string) => asUser(user,`select public.orbita_salvar_evento_calendario('${data}'::jsonb,null)`);
  it('somente a coordenação cadastra e o histórico é gravado junto', () => {
    const input = calendarEvent({data_inicio:'2026-04-05',data_final:'2026-04-05'});
    expect(() => saveEvent(1,input)).toThrow(/Apenas a coordenação/);
    const event = saveEvent(3,input);
    expect(asUser(1,`select bloqueia_aulas from orbita_calendario_eventos where id='${event}'`)).toBe('t');
    expect(asUser(1,`select acao from orbita_calendario_historico where evento_id='${event}'`)).toBe('cadastro');
  });
  it('feriado bloqueia planejamento e cancelamento devolve a data sem apagar o evento', () => {
    const event = saveEvent(3,calendarEvent());
    const blockedPlan = JSON.stringify({turma_id:id(10),titulo:'Aula no feriado',data_prevista:'2026-04-06'});
    expect(() => asUser(1,`select public.orbita_criar_planejamento('${blockedPlan}'::jsonb,null)`)).toThrow(/Data bloqueada.*Feriado municipal/);
    asUser(3,`select public.orbita_situacao_evento_calendario('${event}','cancelado')`);
    const plan = asUser(1,`select public.orbita_criar_planejamento('${blockedPlan}'::jsonb,null)`);
    expect(plan).toMatch(/^[0-9a-f-]{36}$/);
    expect(asUser(1,`select situacao from orbita_calendario_eventos where id='${event}'`)).toBe('cancelado');
    expect(asUser(1,`select count(*) from orbita_calendario_historico where evento_id='${event}'`)).toBe('2');
  });
  it('abrangência de outra turma não bloqueia esta turma', () => {
    saveEvent(3,calendarEvent({nome:'Formação da outra turma',data_inicio:'2026-04-07',data_final:'2026-04-07',abrangencia:'turmas',turma_ids:[id(20)]}));
    const plan = JSON.stringify({turma_id:id(10),titulo:'Aula preservada',data_prevista:'2026-04-07'});
    expect(asUser(1,`select public.orbita_criar_planejamento('${plan}'::jsonb,null)`)).toMatch(/^[0-9a-f-]{36}$/);
    const other = JSON.stringify({turma_id:id(20),titulo:'Aula bloqueada',data_prevista:'2026-04-07'});
    expect(() => asUser(2,`select public.orbita_criar_planejamento('${other}'::jsonb,null)`)).toThrow(/Data bloqueada/);
  });
  it('evento institucional e formação são informativos e não bloqueiam', () => {
    saveEvent(3,calendarEvent({nome:'Feira de ciências',data_inicio:'2026-04-08',data_final:'2026-04-08',categoria:'evento_institucional'}));
    saveEvent(3,calendarEvent({nome:'Formação pedagógica',data_inicio:'2026-04-08',data_final:'2026-04-08',categoria:'formacao_pedagogica'}));
    const plan = JSON.stringify({turma_id:id(10),titulo:'Aula na feira',data_prevista:'2026-04-08'});
    expect(asUser(1,`select public.orbita_criar_planejamento('${plan}'::jsonb,null)`)).toMatch(/^[0-9a-f-]{36}$/);
    expect(sql(`select count(*) from orbita_calendario_eventos where data_inicio='2026-04-08' and bloqueia_aulas`)).toBe('0');
  });

  const periods = (year: number, count: number) => JSON.stringify(Array.from({length:count},(_,index) => ({
    numero:index+1,data_inicio:`${year}-${String(index*3+1).padStart(2,'0')}-01`,data_final:`${year}-${String(index*3+3).padStart(2,'0')}-28`
  })));
  const savePeriods = (user: number, year: number, regime: string, dados: string) => asUser(user,`select public.orbita_salvar_periodos_letivos(${year},'${regime}','${dados}'::jsonb)`);
  it('coordenação configura 4 bimestres, 3 trimestres ou 2 semestres e professor consulta', () => {
    expect(savePeriods(3,2030,'bimestre',periods(2030,4))).toBe('4');
    expect(savePeriods(3,2031,'trimestre',periods(2031,3))).toBe('3');
    expect(savePeriods(3,2032,'semestre',periods(2032,2))).toBe('2');
    expect(asUser(1,`select count(*) from orbita_periodos_letivos where ano=2030`)).toBe('4');
    expect(asUser(1,`select regime || ':' || count(*) from orbita_periodos_letivos where ano=2031 group by regime`)).toBe('trimestre:3');
  });
  it('professor não altera períodos e escrita direta é bloqueada', () => {
    expect(() => savePeriods(1,2033,'semestre',periods(2033,2))).toThrow(/Apenas a coordenação/);
    expect(() => asUser(1,`delete from orbita_periodos_letivos where ano=2030`)).toThrow(/permission denied/);
  });
  it('rejeita quantidade incorreta e sobreposição sem apagar a configuração anterior', () => {
    expect(() => savePeriods(3,2030,'bimestre',periods(2030,3))).toThrow(/exatamente 4/);
    const overlap = JSON.parse(periods(2030,4)) as {data_inicio:string}[];
    overlap[1]!.data_inicio = overlap[0]!.data_inicio;
    expect(() => savePeriods(3,2030,'bimestre',JSON.stringify(overlap))).toThrow(/sobrepor/);
    expect(asUser(1,`select count(*) from orbita_periodos_letivos where ano=2030`)).toBe('4');
  });
});
