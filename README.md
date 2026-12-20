# Monteverso · cliente web

Interface em português para jogar os jogos de tabuleiro do Monteverso. Hoje o catálogo tem Damas, e o site já está preparado para outros jogos, inclusive com mais de dois jogadores. O catálogo é público. Perfil, histórico, ranking, lobby, salas e mesa usam a sessão por cookie da API.

Este repositório é independente da API: pode ser clonado, compilado e testado sozinho. Para configurar banco, email e o servidor ASP.NET Core, consulte o README do repositório `mntz-games-api`. Não é necessário cloná-lo em uma pasta vizinha. O contrato entre os dois é HTTP/WebSocket, sem imports de arquivos externos.

## Organização do repositório

```text
mntz-games-front/
├── src/
│   ├── App.tsx         # Rotas e casca do site; único ponto que lê o registro de jogos
│   ├── platform/       # Contas, catálogo, lobby, salas, mesa, histórico, ranking e o contrato GameClient
│   ├── games/
│   │   ├── index.ts    # Registro dos jogos deste build
│   │   └── checkers/   # Damas: cliente, mesa, regras locais e arte do card
│   └── assets/brand/   # Marca
├── public/
├── tests/              # Testes de interface, contratos com transporte simulado e fronteiras
├── docs/               # Planejamento e evidências
├── package.json
├── yarn.lock
└── README.md
```

Mantenha código em `src`, testes em `tests` e documentação em `docs`. A plataforma (`src/platform`) não conhece nenhum jogo: recebe os jogos pelo contrato `GameClient`, que `App.tsx` repassa ao `GamesProvider`. Cada jogo fica em `src/games/<pasta>`, pode importar a plataforma mas nunca outro jogo, e é registrado em `src/games/index.ts`. O teste [architecture.test.ts](./tests/architecture.test.ts) garante essas três regras. Configurações e lockfile devem permanecer na raiz deste repositório. Não adicione dependências de caminhos fora dele. O [plano do frontend](./docs/plan.md), as [evidências](./docs/batch-report.yaml) e o [manual da marca](./src/assets/brand/brand-guidelines.md) acompanham o código.

## Executar

Na pasta `mntz-games-front`, com Node 22.12+ e Yarn Classic:

```powershell
yarn install --frozen-lockfile
yarn dev
```

Para usar contas e jogar, disponibilize a API em `http://localhost:5080` e configure nela `Site:PublicUrl=http://localhost:5173`. Abra **o endereço do Vite** no navegador: ele encaminha `/api` e `/hub` (incluindo WebSocket) sem exigir CORS. O frontend não precisa de chaves, credenciais, URL de banco ou configuração de SMTP. Build, lint e testes abaixo não precisam da API em execução.

```powershell
yarn test
yarn lint
yarn build
```

`dist` contém o site estático, o ícone e os arquivos WOFF2 de Inter e Manrope, com as respectivas licenças em `licenses`. Cada jogo vira um pedaço separado do bundle, carregado só quando a mesa dele abre. Em produção, use HTTPS e uma única origem: encaminhe `/api/*` e `/hub/*` ao backend; sirva os ativos estáticos e devolva `index.html` para as demais rotas da aplicação. Os links de email, sala e mesa precisam funcionar também quando abertos diretamente.

## Executar pelo VS Code

Depois de instalar as dependências, abra este repositório, selecione **Monteverso: Frontend** em Executar e Depurar e pressione **F5**. O [launch.json](./.vscode/launch.json) inicia e depura o servidor Vite na porta 5173 e abre a aplicação no navegador padrão, sem tentar anexar o depurador do navegador. Isso evita falhas de conexão com o Edge. Saídas e erros do servidor aparecem no Console de Depuração. É necessário Node no PATH.

Para iniciar a API e o frontend juntos no workspace local, abra a pasta pai `mntz-games`, que contém os dois repositórios e as configurações conjuntas em sua própria `.vscode`. Selecione **Monteverso: API + Frontend** e pressione **F5**, sem trocar de workspace. Essa configuração local assume clones lado a lado; seus caminhos podem ser ajustados sem mudar nenhum build. As configurações individuais deste repositório continuam independentes. Banco, segredos e migrações devem ser preparados seguindo o README da API. O frontend não armazena essas credenciais.

## Fluxos

Tudo nesta seção vale para qualquer jogo; o que é próprio de Damas está em [Damas](#damas).

### Catálogo, lobby e salas

- `/` e `/catalog` mostram um card por jogo. Um jogo aparece quando existe nos dois lados: no catálogo da API (`GET /api/games`), que traz nome, modos, categorias e lugares, e no registro deste build, que traz o card, a arte, a regra resumida e a mesa. **Entrar no lobby** abre `/lobby?game={id}`.
- `/lobby` mostra o seletor de jogo (quando há mais de um), os modos do jogo com o rótulo que ele define (em Damas, **Ritmo**) e a categoria de rating do modo, quando houver. **Buscar partida** entra na fila daquele jogo e modo. **Criar sala** abre uma sala com o número de lugares (quando o modo aceita uma faixa) e a opção **Sala pública**.
- Pré-seleção: o jogo do endereço (`?game=`), senão o da última partida da conta, senão o primeiro do catálogo. O modo é o último jogado naquele jogo; sem partidas anteriores, ou se o modo foi removido, vale `5+0` quando o jogo tiver esse modo, senão o primeiro. Uma fila ou sala ativa trava o seletor no jogo e no modo dela. Atualizações automáticas não substituem uma escolha manual feita na tela.
- Na fila, o painel mostra **Procurando adversário…** (ou **Procurando jogadores…** em mesas de mais de dois) até a mesa se formar.
- O painel da sala mostra o link para copiar, os jogadores e os lugares livres. O anfitrião inicia a partida quando houver o mínimo de jogadores do modo e pode fechar a sala; os demais podem sair. Uma sala privada vale 1 dia. Uma sala pública deixa de aparecer cerca de 90 segundos depois que o anfitrião fecha o site. **Mesas abertas** lista as salas públicas do jogo selecionado que têm lugar livre e não estão confirmando o início; **Entrar** ocupa um lugar.
- Confirmação: quando a fila forma uma mesa ou o anfitrião inicia a sala, todos têm 60 segundos para **Confirmar** (o anfitrião já conta como pronto). A partida começa assim que todos confirmam. Na fila, quem não confirma perde o lugar e os demais voltam à fila; na sala, quem não confirma sai dela.
- `/invite/{code}` é o link da sala e preserva o destino durante login e cadastro. Antes de entrar, a pessoa vê quem convida, o jogo, a categoria, o modo, os jogadores e, numa sala privada, até quando o link vale; o código não aparece. A página avisa quando a sala está cheia ou confirmando o início, quando é a própria sala e quando entrar tira a pessoa da fila ou de outra sala. Um link expirado ou já usado mostra o aviso sem o botão de entrar.

### Mesa

- `/match/{id}` serve todos os jogos. A plataforma mostra o nome do jogo, o modo e o botão de som e entrega o tabuleiro ao componente `Table` do jogo, carregado só quando a mesa abre. O jogo recebe o painel de situação e os cartões de assento e decide onde mostrá-los. Cada jogada é enviada com a versão atual da partida; vez, relógios e resultado são definidos pelo servidor. Se esta versão do site não souber desenhar o jogo da partida, a página pede para atualizar e mantém o painel de situação.
- O painel de situação diz de quem é a vez (com a dica do jogo quando é a sua), avisa nos primeiros segundos quando o relógio começa a correr e mostra a contagem de reconexão de quem caiu: com dois jogadores, o outro vence por abandono; com mais, quem caiu sai da partida. Os cartões de assento mostram o nome (que abre o perfil), **Online/Offline**, o relógio e o papel definido pelo jogo (em Damas, Brancas e Pretas). Partidas sem relógio não exibem relógio nem prazo por tempo.
- A proposta de empate só aparece nos jogos que a permitem. A partida termina empatada quando todos aceitam; uma recusa mantém o jogo.
- **Desistir** conta como derrota comum, sem multa: com dois jogadores a partida acaba; com mais, quem desiste fica em último e a partida segue. Sair pelos links do site ou pelos botões voltar/avançar do navegador abre a mesma confirmação, **Sair da partida?**. Fechar ou recarregar a aba usa o aviso padrão do navegador (que só aparece depois de alguma interação com a página).
- Os sons de início e fim são da plataforma; cada jogo toca os sons dos próprios lances. Todos são sintetizados no navegador (sem arquivos de áudio) e silenciáveis pelo botão ao lado do modo; a preferência fica em `localStorage`. O navegador só libera áudio após a primeira interação com a página.
- No fim, um modal mostra o resultado, a classificação de rating de quem jogou e o placar do confronto entre as mesmas pessoas naquele jogo: com dois jogadores, lado a lado (vitória 1, empate 0,5); com mais, por colocação. **Revanche** é pedida por cada participante e começa quando todos pediram e continuam na mesa. Os lugares giram (o jogo explica como; em Damas as cores se invertem) e todos são levados à nova mesa, mesmo quem estiver em outra página do site. Quem não jogou vê só o resultado, sem presença, revanche ou modal.

### Ranking

- **Ranking** (`/ranking`) mostra a temporada atual de um jogo, por categoria. Com mais de um jogo com ranking, botões escolhem o jogo; `/ranking?game={id}` abre um jogo direto. A tabela abre na primeira categoria oferecida por algum modo do lobby; categorias ainda sem modo ficam a um clique. Jogos sem categorias não têm ranking. Fila, salas e revanches contam igualmente após a abertura da competição; modos sem categoria são casuais.
- A API ordena o ranking. Na mesma divisão, MD3 vem primeiro (mais vitórias, depois menos derrotas); fora da série vale o maior PDL. Empates favorecem quem atingiu aquela classificação antes. Cada rating tem MD5 própria por temporada, com teto de Diamante 1 e 10 PDL iniciais. Nas primeiras 20 partidas daquele rating, depois da MD5, a variação de PDL pode ultrapassar 35. O rebaixamento leva a perda para a divisão anterior, respeitando 60–90 PDL.
- Perfis mostram, para cada jogo com ranking, o progresso de cada categoria e o atalho para o ranking daquele jogo. Na MD5 aparece apenas o número de partidas classificatórias; na MD3, o placar da série substitui os PDL. A proteção restante vem da API: ao entrar nas divisões 2 ou 3, recebe-se 1; na divisão 1 ou em Campeão, 3, exceto em Madeira 1, que não permite rebaixamento. Não há acúmulo. O participante vê a classificação daquele momento no modal de encerramento e na lateral; ao reabrir a mesa, o resumo continua na lateral. O MMR não é enviado ao navegador.
- **Ranking → Configurações da temporada** (`/settings`) é exclusivo de contas com papel `Admin` no Identity. Após a atribuição do papel, entre novamente. Inicie a primeira temporada e defina a data de término quando quiser. A próxima começa à meia-noite de Brasília após o último dia escolhido. A temporada vale para todos os jogos. Antes da primeira temporada, não há pontuação.

### Contas, perfis e histórico

- `/confirm` e `/reset` pedem primeiro só o email e, depois do envio, abrem a etapa do código de 6 dígitos, com reenvio após 60 segundos e opção de usar outro email. Quem já recebeu um código pode ir direto para essa etapa com **Digitar código**. O botão do email abre `?token=…` (sem o email): em `/confirm` a conta é confirmada sozinha, sem nenhum campo; em `/reset` a tela pede só a nova senha. Após o cadastro a tela do código abre em seguida e, confirmado o email, o jogador entra direto. O cliente não persiste senha, código, token de email ou cookie em armazenamento JavaScript.
- Nos campos de senha, o ícone de olho mostra ou oculta o valor digitado; cada campo começa oculto e tem controle independente.
- Na edição do perfil, a capa reúne o banner e a foto circular sobreposta à esquerda, sem card branco ou textos. Os lápis no canto inferior direito de cada imagem abrem o modal correspondente; na prévia, o lápis nessa mesma posição permite selecionar o arquivo. O modal do banner também mostra a foto sobreposta. Ambos permitem enviar e remover a imagem. Cancelar descarta a seleção; salvar ou remover fecha o modal. A foto aceita PNG/JPEG de até 10 MB e o banner, de até 15 MB. Use uma imagem horizontal 3:1 para evitar recortes no banner. A API reduz e comprime antes de salvar.
- Ao escolher uma foto ou um banner, arraste a prévia e ajuste o zoom com a roda do mouse sobre a imagem ou pelo controle abaixo dela. Também é possível mover a imagem com as setas do teclado. A foto usa enquadramento quadrado (exibido em círculo) e o banner usa 3:1; o servidor salva a área escolhida.
- A página continua rolando ao fundo quando há um modal aberto. A barra de rolagem da aplicação também fica sob o fundo desfocado do modal.
- Resultados pontuais e falhas de ações aparecem em notificações temporárias no canto superior direito da tela, inclusive quando há um modal aberto. Um único `ToastContainer` é declarado na raiz (`App`); um portal com popover mantém as notificações acima dos modais nativos e permite fechá-las sem fechar o modal. Instruções, avisos contínuos e erros com opção de recuperação permanecem na tela.
- `/profile` usa a mesma estrutura do perfil de outros jogadores (`/player/{id}`): foto sobre o banner, nome em um card separado (sem email), o ranking de cada jogo e o histórico paginado (10 por página) com filtros por jogo e nome do adversário. Apenas no próprio perfil aparece o lápis de edição; o botão **Contra mim** aparece só no perfil de outros. Permite sair e acessar a edição pelo ícone de lápis (`/profile/edit`). Na edição, nome, email e senha mascarada aparecem em **Dados do jogador**, cada um com um lápis para abrir seu modal. A foto de perfil pode ser enviada ou removida; o avatar também aparece no cabeçalho, nas salas e nas partidas. **Nome de jogador**: o botão **Salvar** só habilita quando há mudança; espaços extras são normalizados e um nome já usado por outro jogador (sem diferenciar maiúsculas) mostra o erro do servidor. **Email**: edite o endereço e use **Salvar**; o modal pede a senha atual e depois o código de 6 dígitos enviado ao novo endereço, com reenvio após 60 segundos. Ao fechar o modal ou sair da página é preciso iniciar o fluxo novamente. O email atual só muda depois da confirmação; o cabeçalho e o perfil são atualizados na hora. O botão do email abre `/email-change?token=…`, que confirma sozinho, sem campos, mesmo em outro navegador ou sem sessão (nesse caso oferece ir ao login). A senha digitada fica só na memória da tela, para o reenvio. **Senha**: informe a senha atual, a nova senha e sua confirmação; uma checklist mostra em tempo real o que falta para habilitar **Salvar**, incluindo a exigência de que a nova senha seja diferente da atual. `/history` dá acesso aos resultados e às mesas encerradas.
- Na mesa, o nome de outro jogador (assento e placar final) abre `/player/{id}`: o perfil público dele, com foto, banner, nome, ranking e histórico de partidas, sem email. O histórico de outro jogador tem páginas de 10 partidas, filtros por jogo e nome do adversário e o botão **Contra mim**. **Ver partida** abre uma mesa encerrada; quem não jogou pode ver o estado final, sem interagir. Tanto no seu histórico quanto no de outro jogador, cada partida mostra o nome do jogo, além do modo, da data e do resultado (vitória, empate ou derrota, com cores diferentes). Durante uma partida em andamento, sair pelo nome pede a mesma confirmação dos outros links.

O evento SignalR `Refresh`, o retorno à aba e a reconexão solicitam novos dados. Há consulta periódica durante a espera, a partida e, depois do fim, enquanto ainda cabe pedir revanche. Na fila ou em uma sala, o cliente envia presença a cada 25 segundos; uma fila expirada não é recriada automaticamente.

### Damas

- Ritmos: 3+0, 3+2, 5+0, 5+3, 10+0, 10+5 e **Sem limite**. As categorias são Blitz (3+0, 3+2, 5+0 e 5+3), Rápidas (10+0 e 10+5) e Clássicas (Sem limite). Bullet existe na API, mas ainda sem ritmo no lobby; por isso o ranking de Damas abre em Blitz. As regras completas e o cálculo das categorias estão no README da API.
- A mesa exibe sempre o lado do jogador embaixo. Escolha primeiro a peça e depois **cada destino** da trajetória; somente um caminho completo presente em `legalMoves` é enviado. As casas do último lance ficam destacadas e a lateral lista todos os lances (`c3-d4`, capturas com `x`). Há sons de lance e captura, além dos sons de início e fim da plataforma.
- Damas permite propor empate. Na revanche, as cores são invertidas.

## Adicionar um jogo

O servidor define as regras, os modos, as categorias e os lugares do jogo (veja "Adicionar um jogo" no README da API). Neste repositório:

1. Crie `src/games/<pasta>/client.ts` exportando um `GameClient` ([games.ts](./src/platform/games.ts)) com o **mesmo `id`** do catálogo da API:
   - `Table`: o componente da mesa, declarado com `lazy(() => import('./Table'))` para que o código do jogo só carregue com a mesa;
   - `card`: série, etiqueta, resumo, jogadores, duração e o componente `Art` do card do catálogo;
   - `rules`: a regra curta mostrada no catálogo;
   - opcionais: `turnHint` (dica exibida na sua vez), `rematchNote` (como os lugares mudam na revanche) e `seat(n)`, que dá a cada assento um `tone` (classe CSS do marcador), um `role` (por exemplo, "Brancas") e o rótulo do relógio.
2. Implemente `Table` com `TableProps`:
   - `match`: a partida; `match.state` é a visão que o jogo do servidor montou para quem está olhando (sem o que essa pessoa não pode ver) e `match.seat` é `null` para quem não joga;
   - `act(action)`: envia a ação e resolve `true` quando o servidor a aceitou; a plataforma cuida da versão, do bloqueio durante o envio (`busy`) e das mensagens de erro;
   - `received`, `reload` e `connected`: para relógios locais, releitura e estado da conexão;
   - `status`: o painel de situação da plataforma, que a mesa posiciona (normalmente no topo da lateral).

   Use `SeatCard` (`src/platform/match/SeatCard.tsx`) nos assentos, `PlayerLink` (`src/platform/PlayerLink.tsx`) para qualquer outro nome de jogador vindo da API e `playSound` (`src/platform/sound.ts`) para os sons dos lances.
3. Registre o cliente em `src/games/index.ts`.
4. Escreva em `tests/` os testes das regras locais e dos fluxos da mesa. O `architecture.test.ts` falha se a pasta não estiver registrada, se a plataforma importar o jogo ou se o jogo importar outro jogo.

Um jogo que só existe na API não aparece no catálogo deste site; uma mesa dele aberta por link mostra o aviso para atualizar. Um jogo que só existe aqui também não aparece.

## Testes

Os testes Vitest exercitam a interface e os contratos HTTP com transporte simulado, incluindo ramificações de captura, respostas atrasadas, validade da fila e atualização após reconectar. O comando `yarn test` também verifica a troca de jogo no lobby, salas privadas e públicas, a confirmação de início, uma mesa de teste com mais de dois jogadores (vez, abandono, desistência, classificação e revanche), a paginação e a troca de jogo e categoria do ranking, retentativas, permissões da temporada, MD3, MD5, Campeão, falha ao desistir e as fronteiras entre plataforma e jogos. Eles não substituem a verificação de duas sessões reais com API, banco e serviço de email.
