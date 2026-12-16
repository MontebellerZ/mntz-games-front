# Monteverso — plano do frontend

Escopo extraído do plano da primeira versão jogável. Este repositório contém apenas a interface, seus testes e sua documentação. Os caminhos abaixo são relativos à raiz do frontend; não dependem da pasta em que a API foi clonada.

## Requisitos

| Requisito | Entrega | Evidência |
|---|---|---|
| REQ-001 Marca e navegação | Site responsivo em português, identidade do kit, início, catálogo, perfil e histórico | `src/App.tsx`, `src/App.scss`, `src/platform/Explore.tsx` |
| REQ-002 Contas | Cadastro, confirmação, login, saída e recuperação consumindo o backend por cookie | `src/platform/pages/account` |
| REQ-003 Damas | Tabuleiro de 64 casas, trajetória completa escolhida entre os lances legais fornecidos pelo servidor | `src/games/checkers` |
| REQ-004 Pareamento | Oito ritmos exatos, entrada, cancelamento e renovação de presença na fila | `src/platform/Lobby.tsx`, `src/platform/useLobby.ts` |
| REQ-005 Convites | Compartilhar convite e preservar o destino durante login ou cadastro | `src/platform/navigation.ts`, `src/platform/Lobby.tsx` |
| REQ-006 Mesa online | Atualizações SignalR, recuperação de estado, relógios e resultado autoritativos | `src/platform/live.ts`, `src/games/checkers/MatchPage.tsx` |

## Tarefas concluídas

- [x] T001 [Plan:1.1] Aplicar identidade, navegação e formulários nos módulos da plataforma.
- [x] T007 [Plan:4.3] Integrar lobby, convites e tabuleiro com seleção de trajetórias completas.

Os identificadores preservam a rastreabilidade da implementação inicial. Regras oficiais, persistência, autenticação e SMTP pertencem ao repositório da API. O frontend não importa esses fontes nem mantém credenciais de infraestrutura.

## Organização e validação

Use `src/platform` para funcionalidades comuns, `src/games` para cada jogo, `tests` para testes do cliente e `docs` para documentação. Novos jogos continuam módulos do mesmo frontend.

Na raiz deste repositório, execute `yarn test`, `yarn lint` e `yarn build`. Esses comandos não precisam de um checkout ou processo do backend. Para validação ponta a ponta, disponibilize a API e configure o proxy HTTP/WebSocket conforme o README.
