# Falhas encontradas nos testes end-to-end

| # | Fluxo | Passos | Esperado | Obtido | Status |
|---|---|---|---|---|---|
| E1 | Sair | Menu do usuário › Sair | Volta para /login e limpa o estado da sessão | Fica na lista de projetos com "Sessão não iniciada ou expirada" e o nome do usuário ainda no cabeçalho. Qualquer resposta 401 da API também deveria levar ao login (preservando a rota de retorno). | aberta |
