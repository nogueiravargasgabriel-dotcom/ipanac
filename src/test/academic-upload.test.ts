import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { describe, expect, it } from 'vitest';

type Lesson = { id: string; professor_id: string; dia_avaliacao: boolean; situacao: string; data_aula: string };
const scope: { OrbitaAcademicRules?: { uploadLessons: (lessons: Lesson[], role: string, id: string) => Lesson[] } } = {};
runInNewContext(readFileSync('public/app/academics-utils.js', 'utf8'), { window: scope });
const rules = scope.OrbitaAcademicRules;
if (!rules) throw new Error('Regras ausentes');
const base: Lesson = { id: 'avaliacao', professor_id: 'p1', dia_avaliacao: true, situacao: 'ativo', data_aula: '2027-02-10' };
describe('Seleção para envio de DOCX', () => {
  it('oferece o dia de avaliação do professor mesmo fora do mês atual', () => {
    expect(rules.uploadLessons([base], 'professor', 'p1').map(a => a.id)).toEqual(['avaliacao']);
  });
  it('não oferece avaliações de outro professor', () => {
    expect(rules.uploadLessons([base], 'professor', 'p2')).toEqual([]);
  });
  it('não oferece aulas comuns', () => {
    expect(rules.uploadLessons([{ ...base, dia_avaliacao: false }], 'professor', 'p1')).toEqual([]);
  });
  it('não oferece avaliações canceladas', () => {
    expect(rules.uploadLessons([{ ...base, situacao: 'cancelado' }], 'professor', 'p1')).toEqual([]);
  });
  it.each(['reprografia', 'admin'])('não oferece envio para %s', role => {
    expect(rules.uploadLessons([base], role, 'p1')).toEqual([]);
  });
});