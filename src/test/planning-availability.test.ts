import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

type Input = { turma: { id: string; ano_letivo?: number }; classDays: object[]; start: string; end: string; periods?: { data_inicio: string; data_final: string }[]; blockers?: (date: string) => string[] };
const scope: { OrbitaBulk?: { availablePlanningDays: (input: Input) => { data: string }[] } } = {};
new Function('window', readFileSync('public/app/bulk-utils.js', 'utf8'))(scope);
const bulk = scope.OrbitaBulk;
if (!bulk) throw new Error('OrbitaBulk missing');
const input: Input = { turma: { id: 'a', ano_letivo: 2026 }, start: '2026-12-01', end: '2026-12-31', classDays: [
  { turma_id: 'a', dia_semana: 3, ativo: true }, { turma_id: 'a', dia_semana: 1, ativo: false }, { turma_id: 'b', dia_semana: 2, ativo: true },
] };
describe('dias disponíveis para planejamento do professor', () => {
  it('oferece todas as quartas e nenhum dia inativo ou de outra turma', () => {
    expect(bulk.availablePlanningDays(input).map(day => day.data)).toEqual(['2026-12-02', '2026-12-09', '2026-12-16', '2026-12-23', '2026-12-30']);
  });
  it('retira a quarta bloqueada pela coordenação', () => {
    expect(bulk.availablePlanningDays({ ...input, blockers: date => date === '2026-12-16' ? ['Suspensão'] : [] }).map(day => day.data)).toEqual(['2026-12-02', '2026-12-09', '2026-12-23', '2026-12-30']);
  });
  it('mantém apenas datas dentro dos períodos letivos configurados', () => {
    expect(bulk.availablePlanningDays({ ...input, periods: [{ data_inicio: '2026-12-03', data_final: '2026-12-20' }] }).map(day => day.data)).toEqual(['2026-12-09', '2026-12-16']);
  });
  it('não oferece aulas em ano diferente do ano da turma', () => {
    expect(bulk.availablePlanningDays({ ...input, start: '2027-12-01', end: '2027-12-31' })).toEqual([]);
  });
});