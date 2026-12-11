import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { describe, expect, it, vi } from 'vitest';

type API = { aulaForm: (a: null, evaluation: boolean) => void };
function setup(admin: boolean) {
  const scope: { OrbitaAcademicRules?: object; OrbitaAcademics?: (args: object) => API } = {};
  runInNewContext(readFileSync('public/app/academics-utils.js', 'utf8'), { window: scope });
  runInNewContext(readFileSync('public/app/academics.js', 'utf8'), { window: scope, document, FormData });
  const factory = scope.OrbitaAcademics;
  if (!factory) throw new Error('API ausente');
  let save: (() => Promise<boolean>) | undefined;
  const rpc = vi.fn().mockResolvedValue({ data: 'lesson1', error: null });
  const api = factory({
    db: { rpc }, state: { users: [{ id: 'p1', nome: 'Professora', role: 'professor' }], classes: [{ id: 'c1', nome: 'Ciências' }] },
    escapeHtml: (x: unknown) => String(x ?? ''), formatDate: (x: string) => x,
    isAdmin: () => admin, refreshApplication: async () => {}, showMessage: vi.fn(),
    openModal: (_title: string, content: string, onSave: () => Promise<boolean>) => {
      document.body.innerHTML = content + '<button data-save-modal></button>'; save = onSave;
    },
  });
  return { api, rpc, save: () => save };
}
describe('Cadastro direto de Dia de Avaliação', () => {
  it('salva o dia de avaliação marcado e vinculado ao professor selecionado', async () => {
    const s = setup(true); s.api.aulaForm(null, true);
    const checkbox = document.querySelector<HTMLInputElement>('[name="dia_avaliacao"]');
    expect(checkbox?.checked).toBe(true);
    for (const [name, value] of Object.entries({ turma_id: 'c1', professor_id: 'p1', data_aula: '2026-12-15' })) {
      const field = document.querySelector<HTMLInputElement | HTMLSelectElement>(`[name="${name}"]`);
      if (!field) throw new Error('Campo ausente'); field.value = value;
    }
    const save = s.save(); if (!save) throw new Error('Gravação ausente'); await save();
    expect(s.rpc).toHaveBeenCalledWith('orbita_salvar_aula', { aula: null, dados: expect.objectContaining({ professor_id: 'p1', turma_id: 'c1', data_aula: '2026-12-15', dia_avaliacao: true }) });
  });
  it('preserva o cadastro de aula comum sem marcar avaliação', () => {
    setup(true).api.aulaForm(null, false);
    expect(document.querySelector<HTMLInputElement>('[name="dia_avaliacao"]')?.checked).toBe(false);
  });
  it('não permite ao professor cadastrar o dia definido pela coordenação', () => {
    expect(() => setup(false).api.aulaForm(null, true)).toThrow('Apenas a coordenação cadastra aulas.');
  });
});