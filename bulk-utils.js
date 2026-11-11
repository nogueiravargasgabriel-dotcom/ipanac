'use strict';

window.IPANACBulk = {
  classNames(text) {
    const names = String(text).split(/\r?\n/).map(name => name.trim()).filter(Boolean);
    if (!names.length) throw new Error('Informe ao menos uma turma.');
    if (names.some(name => name.length > 200)) throw new Error('O nome de cada turma deve ter até 200 caracteres.');
    if (new Set(names.map(name => name.toLocaleLowerCase('pt-BR'))).size !== names.length) {
      throw new Error('Há nomes de turmas repetidos na lista.');
    }
    return names;
  },
  visibleSelection(selected, visibleIds) {
    return visibleIds.filter(id => selected.has(id));
  },
  scheduleEntries(classes, classDays, day) {
    return classDays.filter(item => Number(item.dia_semana) === Number(day) && item.ativo !== false)
      .map(item => ({ item, turma: classes.find(turma => turma.id === item.turma_id) }))
      .filter(entry => entry.turma)
      .sort((a, b) => String(a.item.horario || '99').localeCompare(String(a.item.horario || '99')) || a.turma.nome.localeCompare(b.turma.nome, 'pt-BR'));
  }
};
