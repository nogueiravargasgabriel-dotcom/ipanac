import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';

it('troca o período selecionado e reorganiza as datas e o botão de download', async () => {
  const periods = [
    { ano: 2026, regime: 'bimestre', numero: 1, data_inicio: '2026-01-01', data_final: '2026-03-31' },
    { ano: 2026, regime: 'bimestre', numero: 2, data_inicio: '2026-04-01', data_final: '2026-06-30' },
    { ano: 2026, regime: 'bimestre', numero: 3, data_inicio: '2026-07-01', data_final: '2026-09-30' },
    { ano: 2026, regime: 'bimestre', numero: 4, data_inicio: '2026-10-01', data_final: '2026-12-31' },
  ];
  const state = {
    classes: [{ id: 'a', nome: 'Robótica', professor_id: 'p1' }], users: [{ id: 'p1', nome: 'Ana' }],
    classDays: [{ turma_id: 'a', dia_semana: 1, horario: '08:00', ativo: true }],
    plans: [{ id: '1', turma_id: 'a', titulo: 'Robôs', data_prevista: '2026-12-07', status: 'pendente' }],
  };
  const scope: { OrbitaRequests?: (config: object) => { mountWorkspace: (redraw: () => void, calendar: object) => void } } = {};
  new Function('window', readFileSync('public/app/bulk-utils.js', 'utf8'))(scope);
  new Function('window', readFileSync('public/app/requests.js', 'utf8'))(scope);
  if (!scope.OrbitaRequests) throw new Error('Requests missing');
  const api = scope.OrbitaRequests({ state, escapeHtml: String, isAdmin: () => true, formatDate: String, db: {} });
  document.body.innerHTML = '<section id="view-planejamentos"><article class="card"><table><tbody id="plansBody"></tbody></table></article></section>';
  const calendar = { periods: (year?: number) => year ? periods.filter(period => period.ano === year) : periods, blockers: () => [] };
  const redraw = () => api.mountWorkspace(redraw, calendar);
  redraw();
  document.querySelector<HTMLButtonElement>('[data-plan-view="dias"]')!.click();
  const selector = document.querySelector<HTMLSelectElement>('[data-academic-period]');
  if (!selector) throw new Error('Seletor de período ausente');
  selector.value = '1'; selector.dispatchEvent(new Event('change', { bubbles: true }));
  expect(document.querySelector<HTMLInputElement>('[data-plan-filter="inicio"]')!.value).toBe('2026-01-01');
  expect(document.querySelector<HTMLInputElement>('[data-plan-filter="fim"]')!.value).toBe('2026-03-31');
  expect(document.querySelector('[data-signature-pdf="a"]')!.textContent).toContain('1º bimestre');
  expect(document.querySelector('.class-day-plans')!.textContent).toContain('05/01/2026');
  expect(document.querySelector('.class-day-plans')!.textContent).not.toContain('07/12/2026');
  const current = document.querySelector<HTMLSelectElement>('[data-academic-period]')!;
  current.value = '4'; current.dispatchEvent(new Event('change', { bubbles: true }));
  expect(document.querySelector('[data-signature-pdf="a"]')!.textContent).toContain('4º bimestre');
  expect(document.querySelector('.class-day-plans')!.textContent).toContain('07/12/2026');
});
