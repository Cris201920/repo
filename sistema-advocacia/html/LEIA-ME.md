# Versão em HTML único (com senha)

Um só arquivo HTML com o sistema do escritório:

- **Cadastro**: clientes (confere CPF/CNPJ, formata telefone, barra CPF/CNPJ repetido), casos, atendimentos, documentos e pendências em um só lugar.
- **Agenda de prazos**: providências de atendimentos e pendências em aberto, agrupadas em vencidos, hoje, 7 dias, 30 dias e adiante.
- **Documentos**: envio, escanear pela câmera, juntar imagens em PDF, busca no texto, visualizador, ZIP, pastas e observações.
- **Pendências**: o que falta de cada cliente, com modelos por tipo de ação e "conferir documentos".
- **Gerar documentos (Word)**: na ficha do cliente, *Gerar documento* cria procuração (ad judicia et extra), contrato de honorários (valor, parcelas, êxito, valor por extenso), declaração de hipossuficiência e recibo, com os dados do cadastro e do caso. O que faltar sai como `[PREENCHER: …]` destacado em amarelo, e a tela avisa antes. Dá para baixar ou salvar nos documentos do cliente. Os textos ficam em `src/minutas.js` e devem ser revisados pelo advogado.
- **Busca rápida (Ctrl+K)**: vai para qualquer tela, abre ações (novo atendimento, novo cliente…) e busca clientes, casos, atendimentos e documentos.
- **Planilhas**: exportar clientes, casos, atendimentos e agenda em CSV (abre no Excel).
- **Segurança**: senha do escritório com criptografia, bloqueio automático após 30 minutos sem uso, auditoria, cópia de segurança e restauração.
- **Ficha do cliente em Word**: dados, casos, pendências, histórico de atendimentos, documentos e observações em um arquivo `.docx`.
- **Painel**: prazos, pendências, últimos atendimentos e aniversariantes dos próximos 30 dias; link para abrir a conversa no WhatsApp.
- Tema claro, escuro ou automático; no celular as listas viram cartões.

## Proteções contra perda de dados
- Uma janela com texto digitado não fecha ao clicar fora; o X e o Esc perguntam antes de descartar.
- Se a gravação falhar (sem permissão ou sem conexão), a tela volta ao que estava e mostra o erro: nada aparece como salvo sem estar.
- Uma atualização atrasada do banco não apaga da tela o que acabou de ser salvo (`src/dados.js`).

## Etapa 1 e 2 da transformação (design e painel)
- **Aparência** (menu *Sistema*): 15 temas (Executive Gold, Midnight Black, Royal Blue, Emerald Office, Burgundy Law, Platinum Silver, Ivory Classic, Obsidian, Ocean Professional, Amethyst, Copper Luxury, Minimal White, Forest Dark, Sandstone, Neon Modern), pré-visualização antes de aplicar, cores livres (principal, destaque, menu, fundo, cartões), fonte (Inter, Manrope, DM Sans), tamanho, densidade, estilo dos cartões, sombras, animações (ligadas/reduzidas/desligadas), menu compacto e botão de restaurar. Fica guardado em cada aparelho. O visual original (claro/escuro/automático + paletas) continua sendo o padrão.
- **Menu** em grupos recolhíveis (Visão geral, Gestão jurídica, Documentos, Sistema) e modo compacto.
- **Painel**: 8 indicadores reais, gráficos em SVG (clientes e atendimentos por mês, casos por área, situação dos casos, pendências por urgência, atividade mensal), agenda de hoje, últimos casos/clientes, atalhos; cada pessoa pode ocultar e reordenar os cartões.
- **Notificações**: lembretes internos gerados dos dados (prazos vencidos/próximos, atividade da equipe, backup necessário, aviso de senha padrão, falhas de gravação), com lidas/não lidas, filtros, contador e preferências. **Não são movimentações nem avisos oficiais de tribunais.**
- Código: `src/ui/aparencia.js` (temas), `src/ui/painel.js`, `src/ui/notificacoes.js`, `src/localapi-extra.js` (estatísticas e notificações), `src/design.css` (design system).

## Ainda não feito (próximas etapas)
Agenda com calendário e eventos, Kanban de tarefas, linha do tempo processual e CRM de clientes (etiquetas, favoritos, histórico), central de documentos com versões e duplicados, biblioteca de modelos com variáveis, relatórios em PDF/Excel, módulo financeiro, evolução do assistente de IA (hoje desativado), tour e central de ajuda.

## Login e contas
- **Cada pessoa entra com o próprio e-mail e senha** (mínimo 8 caracteres, letras e números). O primeiro acesso cria a conta do administrador.
- **Como funciona sem servidor:** a chave mestra que cifra os dados é guardada uma vez para cada pessoa, protegida pela senha dela. O nome, o perfil e a situação da conta ficam cifrados; o e-mail não fica gravado em claro (o registro usa um resumo dele). Código em `src/contas.js` (regras) e `src/ui/conta.js` (telas).
- **Perfis:** Administrador(a) (equipe, auditoria, restaurar cópia, chave de recuperação), Advogado(a) e Estagiário(a) (não exclui registros). Os perfis valem dentro do sistema; não são uma barreira criptográfica.
- **Esqueci a senha:** o sistema não envia e-mail. Um administrador abre *Equipe* e usa *Redefinir senha*: a conta passa a ter a senha temporária `ADV2027` e a pessoa é obrigada a escolher outra ao entrar. Opcionalmente, o administrador gera uma **chave de recuperação** (*Segurança e backup*); com ela, qualquer conta pode criar nova senha na tela de login.
- **Desativar** uma conta remove o acesso dela à chave e encerra a sessão aberta em até 1 minuto. Quem já copiou os dados antes continua com a cópia; para encerrar de vez o acesso de quem saiu, também remova o convite no menu Compartilhar do Claude.
- **Proteções:** mensagem única para e-mail ou senha errados, espera crescente depois de 4 falhas seguidas (neste aparelho), bloqueio após 30 minutos sem uso, auditoria de entradas e redefinições.
- **Sistema antigo (senha única):** ao entrar com ela, o administrador cria a conta pessoal e escolhe desativar a senha única.

## Como funciona a senha
A senha do escritório **criptografa os dados no próprio navegador** (PBKDF2 600 mil iterações → chave AES‑256‑GCM).
O armazenamento só guarda texto cifrado. **Se a senha for perdida, ninguém recupera os dados**: faça cópias de segurança
(menu *Acesso e segurança*).

## Cópia de segurança e restauração
- *Baixar cópia de segurança* gera um ZIP com `dados.json` e a pasta `arquivos/`. **A cópia não é criptografada.**
- *Restaurar de uma cópia* (só quem administra) lê esse ZIP e **acrescenta apenas o que ainda não existe**; nada do que já está no sistema é alterado ou apagado. Serve para recuperar dados e para levar o sistema de um aparelho para outro.

## Dois modos (o mesmo arquivo)
- **Publicado como Artifact do Claude**: dados compartilhados entre quem for convidado como *Editor* (por e‑mail); downloads pedem confirmação.
- **Aberto direto no navegador** (`dist/sistema-advocacia.html`): dados só naquele aparelho (IndexedDB). Precisa de internet para carregar as bibliotecas (jsDelivr).

## Gerar de novo
```
cd sistema-advocacia/html
node build.js            # gera dist/artifact.html e dist/sistema-advocacia.html
node --test test/nucleo.test.js
```
Publicação do Artifact: capacidades `db` (regra: `config` só escrita por admin), `assets`, `user`, `downloads`.

## Limites
Arquivos até 14 MB; texto extraído até 90 mil caracteres por documento; perfis (admin/colaborador) seguem os níveis da plataforma, não há controle fino por usuário. O tempo do bloqueio automático é `INATIVIDADE_MIN` em `src/ui/main.js`.

## IA
A IA (Assistente e organização de documentos) está **desativada** nesta versão (`COM_IA = false` em `src/ui/core.js`). Para voltar,
mude para `true`, rode `node build.js` e republique incluindo a capacidade `sample` (`{"images": true}`).

## Animações
Ficam em `src/animacoes.css` (movimento e cores) e `src/ui/animacoes.js` (onda no clique, pulso ao digitar, números que contam).
São desligadas automaticamente para quem ativa "reduzir movimento" no aparelho. Para tirar tudo, remova `animacoes.css` da linha `ler('app.css') + ler('animacoes.css')` em `build.js`.

## Paletas de cores
Seis paletas (Ouro, Vinho, Esmeralda, Safira, Ametista, Cobre) no botão "Tema e cores", valem nos temas claro e escuro.
A escolha é de cada pessoa e fica guardada no aparelho. As cores estão no fim de `src/app.css` (`:root[data-paleta="…"]`) e a lista em `src/ui/tema.js`.

## Senha
A senha é **ADV2027**, igual para todos. No primeiro acesso o sistema só pede para ser iniciado (sem escolher senha); depois, todos entram digitando a senha.
Não há troca de senha, chave de recuperação nem "Esqueci a senha" na tela: a função existe no código (`src/cofre.js`, rotas `/auth/senha` e `/auth/recuperacao` em `src/localapi.js`) e no histórico do git, mas a interface não a mostra.
ADV2027 é curta e previsível: quem conseguir copiar os dados armazenados pode tentar adivinhá-la com programas.
