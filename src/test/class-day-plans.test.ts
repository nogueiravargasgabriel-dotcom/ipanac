import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

type Plan = { id: string; turma_id: string; titulo: string; data_prevista: string; status: string };
type Day = { data: string; horarios: string[]; bloqueios: string[]; planos: Plan[] };
type Bulk = {
  classDayOrganization: (input: { turma: { id: string }; classDays: object[]; plans: Plan[]; start: string; end: string; blockers?: (data: string) => string[] }) => { dias: Day[]; fora: Plan[] };
  signaturePdf: (input: object) => Uint8Array;
};
const scope: { OrbitaBulk?: Bulk } = {};
new Function('window', readFileSync('public/app/bulk-utils.js', 'utf8'))(scope);
const bulk = scope.OrbitaBulk;
if (!bulk) throw new Error('OrbitaBulk missing');

const classDays = [
  { turma_id: 'a', dia_semana: 1, horario: '08:00 - 09:00', ativo: true },
  { turma_id: 'a', dia_semana: 3, horario: '10:00 - 11:00', ativo: true },
  { turma_id: 'a', dia_semana: 5, horario: '14:00', ativo: false },
  { turma_id: 'b', dia_semana: 2, horario: '08:00', ativo: true },
];
const plans: Plan[] = [
  { id: '1', turma_id: 'a', titulo: 'Robôs', data_prevista: '2026-12-07', status: 'pendente' },
  { id: '2', turma_id: 'a', titulo: 'Sensores', data_prevista: '2026-12-08', status: 'pendente' },
  { id: '3', turma_id: 'b', titulo: 'Outra turma', data_prevista: '2026-12-09', status: 'pendente' },
  { id: '4', turma_id: 'a', titulo: 'Fora do período', data_prevista: '2026-12-30', status: 'pendente' },
];

describe('planejamentos organizados pelos dias de aula', () => {
  it('lista apenas os dias da semana ativos da turma no período, com seus planejamentos', () => {
    const { dias } = bulk.classDayOrganization({ turma: { id: 'a' }, classDays, plans, start: '2026-12-07', end: '2026-12-13' });
    expect(dias.map(day => day.data)).toEqual(['2026-12-07', '2026-12-09']);
    expect(dias[0]?.horarios).toEqual(['08:00 - 09:00']);
    expect(dias[0]?.planos.map(plan => plan.id)).toEqual(['1']);
    expect(dias[1]?.planos).toEqual([]);
  });
  it('separa planejamentos do período que não caem em dia de aula', () => {
    const { fora } = bulk.classDayOrganization({ turma: { id: 'a' }, classDays, plans, start: '2026-12-07', end: '2026-12-13' });
    expect(fora.map(plan => plan.id)).toEqual(['2']);
  });
  it('mantém o dia bloqueado visível com o motivo', () => {
    const { dias } = bulk.classDayOrganization({ turma: { id: 'a' }, classDays, plans, start: '2026-12-07', end: '2026-12-07', blockers: () => ['Recesso'] });
    expect(dias[0]?.bloqueios).toEqual(['Recesso']);
    expect(dias[0]?.planos.map(plan => plan.id)).toEqual(['1']);
  });
  it('recusa período invertido ou maior que um ano', () => {
    expect(() => bulk.classDayOrganization({ turma: { id: 'a' }, classDays, plans, start: '2026-12-10', end: '2026-12-01' })).toThrow(/posterior/);
    expect(() => bulk.classDayOrganization({ turma: { id: 'a' }, classDays, plans, start: '2026-01-01', end: '2027-06-01' })).toThrow(/até um ano/);
  });
  it('organiza e identifica o PDF pelo período letivo escolhido', () => {
    const { dias } = bulk.classDayOrganization({ turma: { id: 'a' }, classDays, plans, start: '2026-12-07', end: '2026-12-07' });
    const bytes = bulk.signaturePdf({ titulo: 'Orbita — Planejamentos · 4º bimestre 2026', emitidoEm: '11/12/2026', secoes: [{ turma: 'Robótica (7A)', professor: 'Ana', periodo: '4º bimestre · 01/10/2026 a 31/12/2026', horarios: 'Segunda',
      dias: dias.map(dia => ({ rotulo: dia.data, horarios: dia.horarios.join(', '), bloqueio: '', planos: dia.planos.map(plan => ({ titulo: plan.titulo, descricao: '', situacao: 'Pendente' })) })), fora: [] }] });
    const text = Array.from(bytes, code => String.fromCharCode(code)).join('');
    expect(text).toContain('4º bimestre');
    expect(text).toContain('01/10/2026 a 31/12/2026');
  });
  it('gera um PDF com assinaturas do professor e da coordenação', () => {
    const bytes = bulk.signaturePdf({ titulo: 'Planejamentos', emitidoEm: '11/12/2026', secoes: [{ turma: 'Robótica (7A)', professor: 'Ana', periodo: '01/12/2026 a 31/12/2026', horarios: 'Segunda',
      dias: [{ rotulo: 'Segunda-feira, 07/12/2026', horarios: '08:00', bloqueio: '', planos: [{ titulo: 'Robôs', descricao: '', situacao: 'Pendente' }] }], fora: [] }] });
    const text = Array.from(bytes, code => String.fromCharCode(code)).join('');
    expect(text.startsWith('%PDF-1.4')).toBe(true);
    expect(text).toContain('(Professor\\(a\\) responsável)');
    expect(text).toContain('(Coordenação pedagógica)');
    expect(text).toContain('Robótica \\(7A\\)');
    const xref = Number(/startxref\n(\d+)/.exec(text)?.[1]);
    expect(text.slice(xref, xref + 4)).toBe('xref');
  });
});
