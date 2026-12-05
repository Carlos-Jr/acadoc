# Princípios de UX do editMytex

**Tudo acessível, pouco visível.** O editMytex tem muitas funcionalidades, mas a tela pertence ao
texto. Nenhuma funcionalidade deve disputar a atenção de quem escreve.

## Regras

1. **O texto é o protagonista.** A área de escrita ocupa o centro e a maior parte da tela. Cores,
   selos e animações só aparecem quando pedem uma ação do usuário.
2. **Três formas de chegar a qualquer coisa, sempre as mesmas:**
   - **Paleta de comandos** (`Ctrl+K` ou o campo "Buscar comando" da barra de ferramentas): acesso
     a TODAS as ações do sistema, com busca inteligente.
   - **Menu "/" no texto**: inserção no ponto do cursor (subconjunto "Inserir" da paleta).
   - **Seleção de texto**: ações sobre o trecho (formatar, comentar, Assistente).
3. **Uma única lista de comandos** (`apps/web/src/commands/`). Paleta, menu "/", atalhos de teclado
   e botões leem a mesma definição: nome, descrição, palavras-chave, atalho, ícone, disponibilidade.
   Nenhum comando existe só em um lugar.
4. **Visível por padrão só o essencial:**
   - Cabeçalho: logotipo, nome do projeto, indicador de salvamento (um só), "Configurações do
     documento", "Gerar PDF", menu "⋯" (Histórico, Compartilhar, Verificar documento, Exportar) e
     o usuário.
   - Barra de ferramentas (uma linha): estilo do parágrafo, negrito, itálico, sublinhado, listas,
     alinhamento, atalhos de Figura, Tabela, Quadro e Equação, menu "+" (com os demais elementos
     acadêmicos) e "Buscar comando… Ctrl+K". Em barras estreitas os quatro atalhos recolhem para
     dentro do menu "+".
   - Trilho lateral (5 itens): Documentos, Estrutura, Recursos (Imagens · Referências · Siglas),
     Comentários, Escrita (Notas · Frases · Estatísticas). Embaixo: Histórico e Modo foco.
5. **Descoberta progressiva.** Atalhos aparecem nos menus e na paleta; dicas aparecem uma vez e
   podem ser dispensadas; opções avançadas ficam recolhidas.
6. **Selos e alertas com parcimônia.** Selo numérico só para o que exige ação (comentários abertos,
   problemas na verificação). Nada pisca nem se move sem motivo.
7. **Consistência.** Ícones apenas do lucide-react; textos em português claro e com inicial
   maiúscula; o mesmo nome para a mesma ação em todos os lugares.
8. **Teclado primeiro, mouse sempre.** Toda ação tem caminho por teclado e por clique.
