# Orbita
- [x] Tornar a entrada convidativa com benefícios para escolas e formulário destacado; conferido em 1280, 502 e 390 px, mantendo a autenticação existente.
- [x] Retirar informações secundárias da tela inicial do professor e oferecer cinco acessos diretos: chamada, planejamento, materiais, espaços e instrumentos avaliativos; 20 testes passaram, formulários e sininho conferidos em computador/celular com dados fictícios, painel da coordenação preservado.
- [x] Simplificar a tela inicial do professor: aulas, avisos e atalhos para planejamentos/chamada/avaliações; gráficos de gestão ocultos, acompanhamento recolhido e coordenação preservada; 123 testes passaram e fluxos conferidos em computador/celular com dados fictícios.
- [x] Disponibilizar planejamento na tela inicial do professor apenas nos dias de aula ativos da turma, respeitando períodos letivos e bloqueios da coordenação; 123 testes passaram, cadastro/leitura e recusa de data bloqueada conferidos em computador/celular com dados fictícios.
- [x] Corrigir a entrada de contas recém-cadastradas: autenticar diretamente pelo e-mail interno quando smooth-function falhar e fazer clever-task recriar, com o mesmo UUID, a conta Auth ausente; 8 testes focados passaram e o acesso/troca obrigatória foram verificados no navegador com respostas simuladas.
- [ ] Atualizar clever-task no projeto externo e validar a restauração com a conta real — depende da publicação manual da função pelo proprietário.
- [x] Corrigir ambiguidade de usuario na troca de perfil para Reprografia; erro reproduzido e 13 testes de banco descartável passaram, incluindo atribuição, remoção e autorização.
- [ ] Instalar orbita-correcao-perfil-reprografia.sql no banco externo e repetir a troca com conta real — depende da execução pelo proprietário; o GitHub/Vercel não instala funções no banco externo.
- [x] Marcar automaticamente finais de semana e feriados nacionais brasileiros nas visões mensal e anual, sem inserções no banco; 38 testes passaram e marcações/detalhes foram conferidos no computador e celular; regras de bloqueio institucional preservadas.
- [x] Corrigir o 404 do endereço principal no Vercel encaminhando para /app/; enviado ao GitHub (eb7dc81d), endereço principal confirmado com HTTP 200 e tela de entrada verificada no navegador sem erros.
- [x] Implementar redefinição administrativa de senha para orbit@123 com confirmação e troca obrigatória; 63 testes passaram e o fluxo foi verificado no computador/celular com resposta simulada da função.
- [ ] Atualizar a função clever-task no projeto externo e validar a redefinição com contas reais — depende da publicação manual da função pelo proprietário; o Vercel atualiza somente os arquivos do site.
- [x] Integrar experiência nas telas atuais: filtros combinados, calendário dos planejamentos, pendências e feedback; histórico existente reutilizado. 32 testes passaram e navegação verificada no computador/celular com dados simulados; sessão real não verificada nesta etapa.
- [x] Renomear o projeto no Vercel — feito pelo proprietário como orbitaedu; o endereço atual é orbitaedu-labcos.vercel.app e o antigo ipanac-nine.vercel.app redireciona para ele.
- [x] Publicar filtros, calendário e pendências no Vercel — enviado ao repositório ipanac (main) e confirmado no ar por conferência de conteúdo em orbitaedu-labcos.vercel.app.
- [x] Enviar app.js e bulk-utils.js com o nome Orbita ao GitHub pela conexão existente, sem solicitar chave; versão main atualizada.
- [x] Trocar os textos que ainda diziam IPANAC no app: título da imagem da grade, nome do arquivo baixado e nome interno dos utilitários.
- [x] Atualizar o repositório ipanac com a janela conjunta e confirmar que o Vercel entrega os arquivos novos; configuração do banco preservada. Janela publicada verificada no computador/celular com dados simulados; envio com sessão real permanece pendente.
- [x] Unificar criação de planejamento e pedido de materiais para professores das próprias turmas; janela verificada no computador/celular com dados simulados e gravação atômica validada em banco descartável.
- [x] Instalar complemento orbita-planejamento-materiais.sql — proprietário confirmou “Success. No rows returned”.
- [ ] Validar criação de planejamento com materiais no banco externo — depende de teste com sessão real do professor.
- [x] Enviar a versão atual do Orbita para o repositório ipanac no GitHub; o mesmo endereço do Vercel republica sozinho.
- [x] Renomear o produto e aplicar a identidade visual do Laboratório Cósmico; acesso verificado em computador e celular.
- [x] Apresentar diagnóstico e planejamento da evolução pedagógica e operacional.
- [x] Implementar integração 2.1: formulários de materiais e espaços, devolutiva verde/vermelha, histórico e conflitos implementados e testados com dados simulados; proprietário confirmou execução do SQL com sucesso no banco externo. Validação com sessão real permanece abaixo.
- [x] Instalar solicitações, itens, reservas e histórico no banco existente — proprietário confirmou execução de orbita-integracao-2-1.sql com sucesso. Notificações ainda não implementadas.
- [x] Implementar Calendário Institucional da coordenação com visões mensal/anual, abrangência, histórico, bloqueios e indicadores; 35 testes unitários e 15 testes em banco descartável passaram, e os fluxos foram verificados no computador/celular com dados simulados.
- [x] Publicar o Calendário Institucional no GitHub e no Vercel — commit remoto 4a9deff5; os seis arquivos publicados foram comparados e são idênticos à versão testada.
- [ ] Validar gravação do calendário com conta real da coordenação — complemento confirmado instalado na conversa; sessão real ainda indisponível.
- [ ] Implementar reposições — depende da definição e integração segura dos novos dados no banco existente.
- [x] Validar regras independentes de itens, transições, conflitos de reserva, bloqueios e reposições.
- [x] Importar turmas e estudantes por XLSX com modelo para download; interface e gravação simulada verificadas em desktop e celular.
- [x] Incluir Planejamentos no modelo e na importação usando a tabela existente; fluxo verificado com dados simulados.
- [x] Incluir Calendário, Materiais e Reservas no modelo XLSX; gravação aguarda a estrutura real do banco.
- [ ] Integrar os módulos e testar permissões e concorrência com sessão real — aguarda acesso ao ambiente existente.
- [x] Cadastro de turmas em bloco com professor, modalidade e dias compartilhados.
- [x] Seleção e exclusão confirmada de turmas e estudantes em bloco.
- [x] Grade semanal/diária detalhada e download JPEG de alta resolução.
- [x] Testes de regras e fluxos com dados simulados; telas e JPEG verificados em desktop e celular.
- [ ] Validar exclusões no banco externo real: bloqueado pela ausência de sessão autenticada; a execução com a sessão real ainda não está disponível neste projeto.
- [x] Implementar Estoque Institucional com cadastro, edição, inativação, disponibilidade, reservas, separação, retiradas e histórico conectado às solicitações.
- [x] Testar estoque e permissões: 47 testes unitários, 15 testes da integração anterior e 14 testes de estoque no banco descartável passaram; cadastro, reserva, separação, retirada, histórico, inativação e ligação aos planejamentos foram conferidos em 1280 e 390 px com gravação real no banco temporário. Enviado ao GitHub (3566cc07) e sete arquivos confirmados idênticos no Vercel.
- [ ] Instalar complemento de estoque no banco externo e validar com sessão real — depende da execução pelo proprietário e acesso autenticado.

- [x] Adicionar flag extraclasse e organização independente no cadastro, edição e importação de turmas.
- [x] Restringir professor aos seus vínculos e exibir apenas dias de aula cadastrados pela coordenação.
- [x] Implementar dias de avaliação, envio privado de DOCX, aprovação com histórico e painel Reprografia com RBAC no banco existente.
- [x] Ampliar importação XLSX para turmas, grades e aulas vinculadas, com validação, modelo e gravação atômica.
- [x] Testar novos fluxos: 59 testes unitários e 9 de banco passaram; envio DOCX, aprovação, download de Reprografia e importação Excel verificados pelas telas com banco temporário. Enviado ao GitHub (92a6a014) e arquivos confirmados no Vercel.

- [ ] Instalar orbita-agenda-avaliacoes.sql e ativar armazenamento privado no projeto externo — depende da instalação pelo proprietário; contas reais e estrutura completa do ambiente não estão acessíveis nesta sessão.
- [x] Conferir o repositório e a publicação: os 21 arquivos do site batiam um a um com o envio mais recente (0ee77c47), mas a pasta pública do repositório tinha só 3 arquivos e o site entregava 404 para o visual e as telas novas; a pasta foi completada no repositório (76c15b76) e as 20 rotas do site foram conferidas no ar, todas idênticas à versão testada.

- [x] Remover a grade de horários da tela inicial e uniformizar as caixas no modo escuro; 63 testes passaram, painel e caixas conferidos no navegador local e no site publicado sem nenhuma caixa clara.
- [x] Manter o botão de imagem da grade na tela de turmas, por escolha do proprietário; botão conferido na tela e arquivo JPEG gerado com sucesso.
- [x] Sininho de notificações, avisos com ícones na tela inicial, reenvio direto de provas devolvidas e conclusão de impressão pela Reprografia; 133 testes passaram e os três perfis foram conferidos no navegador.
- [ ] Executar orbita-impressao-reprografia.sql no SQL Editor do banco do Orbita para liberar o botão "Marcar como concluída" (aguarda o proprietário).

- [x] Disponibilizar envio DOCX diretamente na aba Avaliações: 27 testes passaram e seleção, anexo e retorno pendente foram verificados em computador/celular com dados fictícios; conta real não disponível nesta sessão.

- [x] Disponibilizar cadastro explícito de Dia de Avaliação para admin na aba Avaliações e mostrar os dias cadastrados; 21 testes passaram e cadastro/retorno foram verificados em computador e celular com respostas simuladas.
- [x] Identificar a dificuldade relatada no fluxo de avaliações — proprietário informou erro de upload “Bucket not found”; não é um erro de cadastro do dia.

- [ ] Liberar envio DOCX após erro “Bucket not found” no banco externo — coordenação deve acionar Agenda e avaliações → Ativar armazenamento e repetir o envio; sem sessão administrativa externa disponível nesta rodada.

- [x] Organizar planejamentos pelos dias de aula cadastrados (aba "Dias de aula" em Planejamentos) e baixar PDF com assinaturas do professor e da coordenação; testes de regra e verificação no navegador com dados fictícios.
- [x] Configurar ano letivo por bimestre, trimestre ou semestre, organizar Dias de aula e baixar cada período; regras, banco temporário e fluxos da coordenação/professor verificados no computador e celular com dados fictícios.
- [ ] Instalar orbita-periodos-letivos.sql no banco externo e validar com contas reais — dependerá da execução pelo proprietário após a entrega.

## Notas dos estudantes
- [x] Integrar cadastro de avaliações pela coordenação e lançamento por turma/período pelo professor.
- [x] Validar limites e impedir PDF com pendências: 49 testes de regras/telas e 10 de banco descartável passaram; cadastro, gravação, pendências, histórico e PDF conferidos em computador e celular com banco temporário.
- [x] Preparar orbita-notas-estudantes.sql para o banco externo, com GRANTs, acesso restrito, gravação atômica e proteção contra sobrescrita concorrente.
- [ ] Instalar complemento e validar com contas reais — depende do proprietário e de sessão externa.

- [x] Enviar notas ao GitHub (bd153e03) e conferir seis arquivos publicados no Vercel, todos idênticos à versão testada.

## Secretaria
- [x] Adicionar importação em bloco da Secretaria com modelo Excel, turma existente, revisão, nomes existentes ignorados e histórico; 29 testes passaram e modelo, interrupção/retomada e telas foram conferidos no computador e celular com respostas simuladas.
- [ ] Enviar a importação em bloco ao GitHub e confirmar no site publicado.
- [x] Integrar perfil restrito, cadastro e atualização de estudantes, movimentações com histórico, relatórios de faltas e atestados.
- [x] Testar regras, autorizações e telas: 27 testes focados passaram; cadastro, transferência, histórico, atestado, relatório, CSV e restrição de navegação conferidos em computador/celular com banco descartável.
- [x] Enviar integração da Secretaria ao GitHub (d8a83006) e confirmar seis arquivos idênticos no Vercel.
- [ ] Instalar complemento de Secretaria no banco externo e validar com contas reais — depende do proprietário.
