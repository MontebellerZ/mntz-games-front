# Monteverso · cliente web

Interface em português para jogar Damas. O catálogo é público. Perfil, histórico, fila, convites e mesa usam a sessão por cookie da API.

Este repositório é independente da API: pode ser clonado, compilado e testado sozinho. Para configurar banco, email e o servidor ASP.NET Core, consulte o README do repositório `mntz-games-api`. Não é necessário cloná-lo em uma pasta vizinha. O contrato entre os dois é HTTP/WebSocket, sem imports de arquivos externos.

## Organização do repositório

```text
mntz-games-front/
├── src/                # App, plataforma, módulos de jogos e marca
├── public/
├── tests/              # Testes de interface e contratos com transporte simulado
├── docs/               # Planejamento e evidências
├── package.json
├── yarn.lock
└── README.md
```

Mantenha código em `src`, testes em `tests` e documentação em `docs`. Preserve a divisão entre plataforma e jogos dentro de `src`; novos jogos pertencem a `src/games`. Configurações e lockfile devem permanecer na raiz deste repositório. Não adicione dependências de caminhos fora dele. O [plano do frontend](./docs/plan.md), as [evidências](./docs/batch-report.yaml) e o [manual da marca](./src/assets/brand/brand-guidelines.md) acompanham o código.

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

`dist` contém o site estático, o ícone e os arquivos WOFF2 de Inter e Manrope, com as respectivas licenças em `licenses`. Em produção, use HTTPS e uma única origem: encaminhe `/api/*` e `/hub/*` ao backend; sirva os ativos estáticos e devolva `index.html` para as demais rotas da aplicação. Os links de email, convite e mesa precisam funcionar também quando abertos diretamente.

## Executar pelo VS Code

Depois de instalar as dependências, abra este repositório, selecione **Monteverso: Frontend** em Executar e Depurar e pressione **F5**. O [launch.json](./.vscode/launch.json) inicia e depura o servidor Vite na porta 5173 e abre a aplicação no navegador padrão, sem tentar anexar o depurador do navegador. Isso evita falhas de conexão com o Edge. Saídas e erros do servidor aparecem no Console de Depuração. É necessário Node no PATH.

Para iniciar a API e o frontend juntos no workspace local, abra a pasta pai `mntz-games`, que contém os dois repositórios e as configurações conjuntas em sua própria `.vscode`. Selecione **Monteverso: API + Frontend** e pressione **F5**, sem trocar de workspace. Essa configuração local assume clones lado a lado; seus caminhos podem ser ajustados sem mudar nenhum build. As configurações individuais deste repositório continuam independentes. Banco, segredos e migrações devem ser preparados seguindo o README da API. O frontend não armazena essas credenciais.

## Fluxos

- `/catalog` apresenta o jogo; `/lobby` permite entrar na fila de um dos seis ritmos com relógio ou escolher **Sem limite**, além de criar um convite privado.
- **Ranking** (`/ranking`) mostra a temporada atual por categoria de Damas. Blitz reúne 3+0, 3+2, 5+0 e 5+3; Rápidas, 10+0 e 10+5; Clássicas, Sem limite. Bullet está previsto, sem novo ritmo no lobby. Fila, convites e revanches contam igualmente após a abertura da competição.
- A API ordena o ranking. Na mesma divisão, MD3 vem primeiro (mais vitórias, depois menos derrotas); fora da série vale o maior PDL. Empates favorecem quem atingiu aquela classificação antes. Cada rating tem MD5 própria por temporada, com teto de Diamante 1 e 10 PDL iniciais. Nas primeiras 20 partidas daquele rating, depois da MD5, a variação de PDL pode ultrapassar 35. O rebaixamento leva a perda para a divisão anterior, respeitando 60–90 PDL.
- Perfis mostram o progresso de cada categoria. Na MD5 aparece apenas o número de partidas classificatórias; na MD3, o placar da série substitui os PDL. A proteção restante vem da API: ao entrar nas divisões 2 ou 3, recebe-se 1; na divisão 1 ou em Campeão, 3, exceto em Madeira 1, que não permite rebaixamento. Não há acúmulo. O participante vê a classificação daquele momento no modal de encerramento e na lateral; ao reabrir a mesa, o resumo continua na lateral. O MMR não é enviado ao navegador.
- **Ranking → Configurações da temporada** (`/settings`) é exclusivo de contas com papel `Admin` no Identity. Após a atribuição do papel, entre novamente. Inicie a primeira temporada e defina a data de término quando quiser. A próxima começa à meia-noite de Brasília após o último dia escolhido. Antes da primeira temporada, não há pontuação.
- Ao abrir o seletor, fica pré-selecionado o último ritmo jogado pela conta, inclusive **Sem limite**. Sem partidas anteriores, ou se o ritmo foi removido, o padrão é **5+0**. Uma fila ou convite ativo mantém seu próprio ritmo; atualizações automáticas não substituem uma escolha manual feita na tela.
- `/invite/{code}` preserva a mesa desejada durante login e cadastro. Antes de aceitar, o convidado vê quem convida, o jogo, o ritmo e até quando o convite vale; o código não aparece. Um convite expirado ou já usado mostra o aviso sem o botão de aceitar. A validade do convite é de 24 horas.
- `/confirm` e `/reset` pedem primeiro só o email e, depois do envio, abrem a etapa do código de 6 dígitos, com reenvio após 60 segundos e opção de usar outro email. Quem já recebeu um código pode ir direto para essa etapa com **Digitar código**. O botão do email abre `?token=…` (sem o email): em `/confirm` a conta é confirmada sozinha, sem nenhum campo; em `/reset` a tela pede só a nova senha. Após o cadastro a tela do código abre em seguida e, confirmado o email, o jogador entra direto. O cliente não persiste senha, código, token de email ou cookie em armazenamento JavaScript.
- Nos campos de senha, o ícone de olho mostra ou oculta o valor digitado; cada campo começa oculto e tem controle independente.
- Na edição do perfil, a capa reúne o banner e a foto circular sobreposta à esquerda, sem card branco ou textos. Os lápis no canto inferior direito de cada imagem abrem o modal correspondente; na prévia, o lápis nessa mesma posição permite selecionar o arquivo. O modal do banner também mostra a foto sobreposta. Ambos permitem enviar e remover a imagem. Cancelar descarta a seleção; salvar ou remover fecha o modal. A foto aceita PNG/JPEG de até 10 MB e o banner, de até 15 MB. Use uma imagem horizontal 3:1 para evitar recortes no banner. A API reduz e comprime antes de salvar.
- Ao escolher uma foto ou um banner, arraste a prévia e ajuste o zoom com a roda do mouse sobre a imagem ou pelo controle abaixo dela. Também é possível mover a imagem com as setas do teclado. A foto usa enquadramento quadrado (exibido em círculo) e o banner usa 3:1; o servidor salva a área escolhida.
- A página continua rolando ao fundo quando há um modal aberto. A barra de rolagem da aplicação também fica sob o fundo desfocado do modal.
- Resultados pontuais e falhas de ações aparecem em notificações temporárias no canto superior direito da tela, inclusive quando há um modal aberto. Um único `ToastContainer` é declarado na raiz (`App`); um portal com popover mantém as notificações acima dos modais nativos e permite fechá-las sem fechar o modal. Instruções, avisos contínuos e erros com opção de recuperação permanecem na tela.
- `/match/{id}` exibe sempre o lado do jogador embaixo. Escolha primeiro a peça e depois **cada destino** da trajetória; somente um caminho completo presente em `legalMoves` é enviado com a versão da posição. Relógios e resultados são definidos pelo servidor. As casas do último lance ficam destacadas e a lateral lista todos os lances (`c3-d4`, capturas com `x`). Há sons de início, lance, captura e fim, sintetizados no navegador (sem arquivos de áudio) e silenciáveis pelo botão ao lado do ritmo; a preferência fica em `localStorage`. O navegador só libera áudio após a primeira interação com a página. Ao terminar, um modal mostra o resultado e o placar do confronto entre os dois jogadores (vitória 1, empate 0,5).
- Durante a partida, sair pelos links do site ou pelos botões voltar/avançar do navegador abre a confirmação **Sair da partida?**. Confirmar envia uma desistência e conta como derrota comum, sem multa. Fechar ou recarregar a aba usa o aviso padrão do navegador (que só aparece depois de alguma interação com a página). Cada assento mostra **Online/Offline**. Se o adversário cair na vez dele, a lateral mostra a contagem até a vitória por abandono. Nos primeiros 5 segundos das partidas com relógio, a lateral avisa quando o relógio começa a correr. Partidas **Sem limite** não exibem relógio nem prazo por tempo. Uma proposta de empate recebida pode ser aceita ou recusada. No fim, **Revanche** envia o pedido ao adversário (aceitar ou recusar fica no modal e na lateral); quando a revanche começa, os dois são levados à nova mesa, mesmo que quem pediu esteja em outra página do site.
- `/profile` usa a mesma estrutura do perfil de outros jogadores (`/player/{id}`): foto sobre o banner, nome em um card separado (sem email) e o histórico paginado (10 por página) com filtros por jogo e nome do adversário. Apenas no próprio perfil aparece o lápis de edição; o botão **Contra mim** aparece só no perfil de outros. Permite sair e acessar a edição pelo ícone de lápis (`/profile/edit`). Na edição, nome, email e senha mascarada aparecem em **Dados do jogador**, cada um com um lápis para abrir seu modal. A foto de perfil pode ser enviada ou removida; o avatar também aparece no cabeçalho, convites e partidas. **Nome de jogador**: o botão **Salvar** só habilita quando há mudança; espaços extras são normalizados e um nome já usado por outro jogador (sem diferenciar maiúsculas) mostra o erro do servidor. **Email**: edite o endereço e use **Salvar**; o modal pede a senha atual e depois o código de 6 dígitos enviado ao novo endereço, com reenvio após 60 segundos. Ao fechar o modal ou sair da página é preciso iniciar o fluxo novamente. O email atual só muda depois da confirmação; o cabeçalho e o perfil são atualizados na hora. O botão do email abre `/email-change?token=…`, que confirma sozinho, sem campos, mesmo em outro navegador ou sem sessão (nesse caso oferece ir ao login). A senha digitada fica só na memória da tela, para o reenvio. **Senha**: informe a senha atual, a nova senha e sua confirmação; uma checklist mostra em tempo real o que falta para habilitar **Salvar**, incluindo a exigência de que a nova senha seja diferente da atual. `/history` dá acesso aos resultados e às mesas encerradas.
- Na mesa, o nome do adversário (assento e placar final) abre `/player/{id}`: o perfil público dele, com foto, banner, nome e histórico de partidas, sem email. O histórico de outro jogador tem páginas de 10 partidas, filtros por jogo e nome do adversário e o botão **Contra mim**. **Ver partida** abre uma mesa encerrada; quem não jogou pode ver o tabuleiro final e os lances, sem interagir. Tanto no seu histórico quanto no de outro jogador, cada partida mostra o nome do jogo, além do ritmo, da data e do resultado. Durante uma partida em andamento, sair pelo nome pede a mesma confirmação dos outros links. Novos jogos devem usar `PlayerLink` (`src/platform/PlayerLink.tsx`) com o id do jogador vindo da API.

O evento SignalR `Refresh`, o retorno à aba e a reconexão solicitam novos dados. Há consulta periódica durante a espera, a partida e, depois do fim, enquanto ainda cabe pedir revanche. Na fila, o cliente envia presença a cada 25 segundos; uma fila expirada não é recriada automaticamente.

Os testes Vitest exercitam a interface e os contratos HTTP com transporte simulado, incluindo ramificações de captura, respostas atrasadas, validade da fila e atualização após reconectar. O comando `yarn test` também verifica paginação e troca de categoria do ranking, retentativas, permissões da temporada, MD3, MD5, Campeão e falha ao desistir. Eles não substituem a verificação de duas sessões reais com API, banco e serviço de email.
