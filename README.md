# 🍸 Fab's Bar — Bartender • Drinks • Eventos (MVP)

Repositório oficial do sistema web do **Fab's Bar**, integrando o design desenvolvido pela equipe no Figma (*Projeto Site de Drink*) com uma arquitetura completa de **Frontend + Backend/API REST + Comanda Inteligente em Tempo Real + Envio via WhatsApp**.

Este `README.md` serve como **guia completo de orientação para todos os integrantes da equipe** conseguirem rodar, entender a lógica do sistema, revisar, corrigir e evoluir o projeto com total autonomia.

---

## 🚀 1. Como Clonar e Rodar o Projeto na Sua Máquina

O projeto foi construído em **HTML, CSS e JavaScript puro no Frontend** + **Node.js nativo no Backend** (sem dependências pesadas de `node_modules`), para que qualquer integrante consiga rodar em segundos:

### Pré-requisitos
* Ter o **[Node.js](https://nodejs.org/)** (versão 18 ou superior) e o **[Git](https://git-scm.com/)** instalados.

### Passo a passo
```bash
# 1. Clone o repositório (substitua pela URL deste repositório no GitHub)
git clone <URL_DO_REPOSITORIO>
cd barman-drinks-mvp

# 2. Inicie o servidor Backend + Frontend
node server.js
```
*(No Windows, você também pode apenas dar dois cliques no arquivo `iniciar_servidor.bat`).*

### Acessos locais
* **Site Principal (Cliente — Cardápio & Comanda):** `http://localhost:3000`
* **Painel do Barman (Gestão de Comandas & Agenda):** `http://localhost:3000/painel.html`

---

## 🧠 2. Como Funciona o Fluxo Lógico do Sistema (Decisões do MVP)

Durante a revisão do protótipo do Figma, adaptamos o fluxo de um "e-commerce de garrafas avulsas com QR Code Pix" para o **modelo real de contratação de Barman para festas**:

1. **Sem preços fixos por drink no site:** No mercado de barman para eventos, o orçamento varia conforme as **horas de serviço da festa**, o **número de convidados** e **quem fornecerá os insumos**. Por isso, a negociação e o pagamento ocorrem diretamente na conversa via WhatsApp a partir da comanda gerada.
2. **Cardápio Filtrável via API (`GET /api/catalogo`):**
   * O cliente navega pelas 8 opções do **Fab's Bar** (*Mojito*, *Caipirinha*, *Strawberry*, *Tropical Fizz*, *Kiwi Cremoso*, *Morango Cremoso*, *Maracujá* e *Maracujá com Morango*).
   * Pode filtrar por **busca (nome ou fruta/ingrediente)**, **categoria**, **base alcoólica / opção sem álcool** e **ordenação**, além de abrir o modal de **Ficha Técnica** de cada drink.
3. **Comanda com Cruzamento de Dados em Tempo Real (`POST /api/comandas/preview`):**
   * Conforme o cliente altera os drinks escolhidos, a versão (*Com & Sem Álcool*, *Só Com Álcool* ou *Só Sem Álcool* nos drinks compatíveis), **quem fornecerá os ingredientes** (*Fab's Bar fornece tudo* vs. *Cliente compra os insumos*), **data**, **horário de início**, **horas de festa**, **nº de convidados** e **local**, o Backend cruza tudo instantaneamente e retorna:
     * Cronograma do bar (chegada 1h antes para montagem + horário de início e término);
     * Saída estimada de drinks, nº sugerido de bartenders e estimativa de gelo em `kg`;
     * **Lista consolidada de ingredientes em Litros / `ml` / unidades** (descontando automaticamente o destilado quando um drink é marcado como *Somente Sem Álcool*);
     * Consulta em tempo real se a data está livre na agenda (`GET /api/agenda`);
     * Pré-visualização ao vivo do texto estruturado que irá para o WhatsApp.
4. **Registro Oficial + Disparo para o WhatsApp (`POST /api/comandas`):**
   * Valida os campos obrigatórios, grava a comanda em `data/database.json` com protocolo único (`#FAB-001`, `#FAB-002`...) e abre o WhatsApp (`api.whatsapp.com/send`) com toda a comanda pronta.
5. **Painel do Barman (`/painel.html`):**
   * Lista todas as comandas registradas e mensagens do formulário de contato.
   * Quando o barman muda o status de uma comanda para **`Confirmada`**, aquela data passa a constar automaticamente como **ocupada/reservada** na agenda do site em tempo real!

---

## 📂 3. Mapa de Arquivos — Onde Mexer em Cada Parte?

```text
barman-drinks-mvp/
├── data/
│   └── database.json         # Catálogo de drinks, WhatsApp do barman, avaliações, agenda e comandas salvas
├── public/
│   ├── index.html            # Página principal do cliente (Home, Sobre, Cardápio, Modal e Drawer da Comanda)
│   ├── painel.html           # Painel administrativo do Barman (comandas e mensagens recebidas)
│   ├── css/
│   │   └── styles.css        # Identidade visual escura (#140916, #FF4634, #D8A458 e #FFECD1) responsiva
│   ├── js/
│   │   └── app.js            # Lógica do Frontend, remoção de fundo da logo, filtros e sincronia com a API
│   └── img/                  # Logo sem fundo (logo-fabs-bar.png), artes dos 8 drinks e fotos das seções
├── iniciar_servidor.bat      # Atalho Windows para iniciar o servidor com 2 cliques
├── package.json              # Metadados e scripts (`npm start` / `npm run dev`)
└── server.js                 # Servidor HTTP + Rotas da API REST + Motor de cruzamento de insumos
```

### Guia rápido de manutenção para a equipe:
* **Trocar o número real de WhatsApp, telefone ou e-mail do Fab's Bar:**
  Edite o bloco `"config"` no topo de `data/database.json` (use formato `55` + DDD + número, apenas dígitos, em `whatsappBarman`).
* **Adicionar, editar ou remover drinks e ingredientes:**
  Edite o array `"drinks"` em `data/database.json` e coloque a imagem correspondente em `public/img/`.
* **Ajustar a fórmula de doses por convidado, gelo ou nº de convidados por barman:**
  Veja `config` em `data/database.json` e a função `cruzarDadosComanda()` em `server.js`.
* **Ajustar textos, cores, fontes ou responsividade Mobile/Tablet/Desktop:**
  Edite `public/index.html` e as variáveis `:root` no início de `public/css/styles.css`.

---

## 🔌 4. Documentação das Rotas da API (`server.js`)

| Método | Rota | Descrição |
| :--- | :--- | :--- |
| `GET` | `/api/catalogo` | Retorna configurações, categorias, bases, avaliações e lista de drinks filtrada (`?busca=&categoria=&base=&ordenar=`). |
| `GET` | `/api/agenda?data=YYYY-MM-DD` | Verifica se uma data específica está disponível, inválida (passada) ou já reservada. |
| `POST` | `/api/comandas/preview` | Recebe o rascunho da comanda e devolve todo o cruzamento técnico e prévia do WhatsApp em tempo real (sem gravar no banco). |
| `POST` | `/api/comandas` | Valida campos obrigatórios, grava a comanda com código `#FAB-XXX` em `data/database.json` e retorna `whatsappUrl`. |
| `GET` | `/api/comandas` | Lista todas as comandas e mensagens de contato registradas para exibição no `/painel.html`. |
| `PATCH` | `/api/comandas/:codigo` | Atualiza o status de uma comanda (`Aguardando Orçamento no WhatsApp`, `Confirmada`, `Cancelada`). |
| `POST` | `/api/contatos` | Registra mensagens enviadas pelo formulário de contato do rodapé da página inicial. |

---

## 🤝 5. Fluxo Recomendado de Git para a Equipe Trabalhar Sem Conflitos

Para evitar sobrescrever o trabalho dos colegas no repositório compartilhado:

1. **Antes de começar a mexer no código**, puxe sempre as últimas alterações do GitHub:
   ```bash
   git pull origin main
   ```
2. **(Opcional, mas recomendado)** Crie uma branch para a sua tarefa ou melhoria:
   ```bash
   git checkout -b melhoria/nome-da-tarefa
   ```
3. **Teste localmente** rodando `node server.js` e conferindo em `http://localhost:3000`.
4. **Salve e envie suas alterações:**
   ```bash
   git add .
   git commit -m "Descrição clara do que foi ajustado"
   git push origin HEAD
   ```
   *(Se estiver na `main`, use `git push origin main`; se criou uma branch, abra um Pull Request no GitHub para revisar e juntar à `main`).*

> **Dica sobre `data/database.json`:** Durante testes locais de criação de comandas, o arquivo `data/database.json` ganha registros dentro de `"comandas": [...]`. Antes de dar `git commit`, se quiser manter o repositório limpo apenas com o catálogo oficial, deixe `"comandas": []` e `"mensagensContato": []` vazios!
