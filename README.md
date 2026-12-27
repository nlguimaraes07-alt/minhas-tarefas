# Minhas Tarefas

App web instalável (PWA) para tarefas pessoais. Funciona offline. Sem login, guarda tudo só no próprio aparelho; com login do Google, sincroniza entre aparelhos e envia avisos.

- **Fixas**: repetem todo dia, em certos dias da semana ou num dia do mês, e desmarcam sozinhas.
- **Variáveis**: tarefas avulsas, com ou sem data, que ficam até serem concluídas.
- **Crítico**: fica no topo e o aviso se repete a cada hora, até 3 vezes.
- **Lousa**: cada assunto é um quadro, com as atividades em post-its. No PC, os quadros já aparecem abertos. Arraste pelo nome para mudar de lugar.
- **Notas**: anotações simples, com busca, que podem virar tarefa. No celular, dá para ditar (o navegador transcreve pela internet).

Toque no círculo para marcar como feita e no nome para renomear, mudar o tipo ou apagar.

Para instalar no Android: abra no Chrome e toque em **Instalar** (ou menu ⋮ → **Adicionar à tela inicial**).

## Código

- `index.html`, `sw.js`: o app.
- `src/`: ligação com o Firebase. Depois de mudar, rode `npm install && npm run build` para gerar `cloud.js` e `sw-cloud.js`.
- `servidor/firestore.rules`: regras do banco (colar no console do Firebase, com o seu e-mail).
- `servidor/agendador.gs`: envia os avisos (colar no Google Apps Script). A chave da conta de serviço nunca entra no repositório.
