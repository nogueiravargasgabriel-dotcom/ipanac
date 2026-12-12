import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

type Period = { numero: number; nome: string; data_inicio: string; data_final: string };
type Operations = {
  defaultAcademicPeriods: (ano: number, regime: string) => Period[];
  academicPeriods: (input: { ano: number; regime: string; periodos: Period[] }) => { ano: number; regime: string; periodos: Period[] };
  academicPeriodLabel: (regime: string, numero: number) => string;
};
const scope: { OrbitaOperations?: Operations } = {};
new Function('window', readFileSync('public/app/bulk-utils.js', 'utf8'))(scope);
const rules = scope.OrbitaOperations;
if (!rules) throw new Error('Regras operacionais ausentes');

describe('períodos letivos configuráveis', () => {
  it.each([['bimestre', 4], ['trimestre', 3], ['semestre', 2]])('oferece a quantidade correta para %s', (regime, quantidade) => {
    const periodos = rules.defaultAcademicPeriods(2027, regime);
    expect(periodos).toHaveLength(quantidade);
    expect(rules.academicPeriods({ ano: 2027, regime, periodos }).periodos.map(periodo => periodo.numero)).toEqual(Array.from({ length: quantidade }, (_, index) => index + 1));
  });

  it('nomeia cada opção disponível para download', () => {
    expect(rules.academicPeriodLabel('bimestre', 4)).toBe('4º bimestre');
    expect(rules.academicPeriodLabel('trimestre', 3)).toBe('3º trimestre');
    expect(rules.academicPeriodLabel('semestre', 2)).toBe('2º semestre');
  });

  it('recusa quantidade incorreta e períodos sobrepostos', () => {
    const bimestres = rules.defaultAcademicPeriods(2027, 'bimestre');
    expect(() => rules.academicPeriods({ ano: 2027, regime: 'bimestre', periodos: bimestres.slice(0, 3) })).toThrow(/4 períodos/);
    const sobrepostos = bimestres.map(periodo => ({ ...periodo }));
    sobrepostos[1]!.data_inicio = '2027-03-31';
    expect(() => rules.academicPeriods({ ano: 2027, regime: 'bimestre', periodos: sobrepostos })).toThrow(/sobrepor/);
  });

  it('recusa data fora do ano ou final anterior ao início', () => {
    const semestres = rules.defaultAcademicPeriods(2027, 'semestre');
    expect(() => rules.academicPeriods({ ano: 2027, regime: 'semestre', periodos: [{ ...semestres[0]!, data_inicio: '2027-02-01', data_final: '2027-01-31' }, semestres[1]!] })).toThrow(/posterior/);
    expect(() => rules.academicPeriods({ ano: 2027, regime: 'semestre', periodos: [{ ...semestres[0]!, data_final: '2028-06-30' }, semestres[1]!] })).toThrow(/ano letivo/);
  });
});
