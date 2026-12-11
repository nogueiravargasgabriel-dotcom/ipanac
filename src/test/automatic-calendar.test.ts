import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

type Rules = {
  nationalHolidays: (year: number) => { data: string; nome: string }[];
  automaticCalendarDay: (date: string) => { weekend: boolean; weekday: number; holidays: { data: string; nome: string }[] };
};
const scope: { OrbitaOperations?: Rules } = {};
new Function('window', readFileSync('public/app/bulk-utils.js', 'utf8'))(scope);
const rules = scope.OrbitaOperations;
if (!rules) throw new Error('Regras ausentes');

describe('Marcações anuais automáticas do calendário brasileiro', () => {
  it.each([
    ['2026-01-01', 'Confraternização Universal'], ['2026-04-03', 'Paixão de Cristo'],
    ['2026-04-21', 'Tiradentes'], ['2026-05-01', 'Dia do Trabalho'],
    ['2026-09-07', 'Independência do Brasil'], ['2026-10-12', 'Nossa Senhora Aparecida'],
    ['2026-11-02', 'Finados'], ['2026-11-15', 'Proclamação da República'],
    ['2026-11-20', 'Dia Nacional de Zumbi e da Consciência Negra'], ['2026-12-25', 'Natal']
  ])('marca %s sem cadastro prévio', (data, nome) => {
    expect(rules.automaticCalendarDay(data).holidays).toEqual([{ data, nome }]);
  });
  it.each(['2026-12-12', '2026-12-13'])('marca o final de semana %s', date => {
    expect(rules.automaticCalendarDay(date).weekend).toBe(true);
  });
  it('não marca segunda-feira como final de semana', () => {
    expect(rules.automaticCalendarDay('2026-12-14').weekend).toBe(false);
  });
  it.each([['2027-03-26', 2027], ['2028-04-14', 2028], ['2038-04-23', 2038]] as const)('recalcula Paixão de Cristo em %s', (data, year) => {
    expect(rules.nationalHolidays(year)).toContainEqual({ data, nome: 'Paixão de Cristo' });
  });
  it.each(['2026-02-17', '2026-06-04'])('não classifica ponto facultativo %s como feriado nacional', date => {
    expect(rules.automaticCalendarDay(date).holidays).toEqual([]);
  });
  it('marca 29 de fevereiro em ano bissexto', () => {
    expect(rules.automaticCalendarDay('2020-02-29')).toMatchObject({ weekend: true, weekday: 6 });
  });
  it('não aplica o feriado nacional de Consciência Negra antes de 2024', () => {
    expect(rules.automaticCalendarDay('2023-11-20').holidays).toEqual([]);
  });
  it('rejeita datas inexistentes', () => {
    expect(() => rules.automaticCalendarDay('2026-02-29')).toThrow('data válida');
  });
});