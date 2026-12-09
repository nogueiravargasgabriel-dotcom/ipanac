'use strict';
window.OrbitaStockRules = (() => {
  const categories = ['Papelaria','Materiais pedagógicos','Materiais de laboratório','Componentes eletrônicos','Materiais de robótica','Equipamentos','Materiais de limpeza','Outros'];
  function material(input) {
    const result = {};
    for (const [key,max] of Object.entries({nome:200,codigo:80,unidade:40,localizacao:200,descricao:2000,fornecedor:200,motivo:2000})) {
      const value = String(input[key] || '').trim();
      if (value.length > max || (!value && ['nome','codigo','unidade','localizacao'].includes(key))) throw new Error('Preencha nome, código, unidade e localização dentro dos limites indicados.');
      result[key] = value;
    }
    if (!categories.includes(input.categoria) || !['ativo','inativo'].includes(input.situacao)) throw new Error('Categoria ou situação inválida.');
    result.categoria = input.categoria; result.situacao = input.situacao;
    for (const key of ['quantidade','minima']) {
      const value = Number(input[key]);
      if (input[key] === '' || input[key] == null || !Number.isFinite(value) || value < 0 || value > 99999999999.999 || Math.abs(value*1000-Math.round(value*1000))>0.00001) throw new Error('Use quantidades não negativas com até três casas decimais.');
      result[key] = value;
    }
    if (input.versao) result.versao = input.versao;
    return result;
  }
  const available = row => Math.max(0,Number(row.quantidade)-Number(row.reservada || 0));
  const low = row => row.situacao === 'ativo' && available(row) <= Number(row.minima);
  const compatible = (row,item) => row.situacao === 'ativo' && row.unidade.trim().toLowerCase() === item.unidade.trim().toLowerCase();
  return { categories, material, available, low, compatible };
})();
