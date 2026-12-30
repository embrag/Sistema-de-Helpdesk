# Helpdesk & Gestão de Estoque Tecnológico — Embrag e ASBRAS

<div align="center">

![React](https://img.shields.io/badge/React%2019-20232A?style=for-the-badge&logo=react&logoColor=61DAFB)
![TypeScript](https://img.shields.io/badge/TypeScript%207-007ACC?style=for-the-badge&logo=typescript&logoColor=white)
![Tailwind CSS v4](https://img.shields.io/badge/Tailwind_CSS_v4-38B2AC?style=for-the-badge&logo=tailwind-css&logoColor=white)
![Google Cloud Firestore](https://img.shields.io/badge/Cloud_Firestore-FFCA28?style=for-the-badge&logo=firebase&logoColor=black)
![Vite](https://img.shields.io/badge/Vite%208-646CFF?style=for-the-badge&logo=vite&logoColor=white)
![License](https://img.shields.io/badge/License-MIT-emerald?style=for-the-badge)

<br />

<p align="center">
  <strong>Plataforma corporativa de Helpdesk de TI, controle de SLA dinâmico, gestão de custódia patrimonial com fotos otimizadas e emissão de termos com assinatura eletrônica touchscreen.</strong>
</p>

</div>

---

<p align="center">
  <img src="src/assets/images/manual_admin_hero_1794498907575.jpg" alt="Painel do Administrador de TI e Estoque Tecnológico" width="850px" style="border-radius: 16px; box-shadow: 0 10px 30px rgba(0,0,0,0.15);" />
</p>

---

## 📌 Sumário

1. [Visão Geral](#-visão-geral)
2. [Tecnologias Utilizadas](#-tecnologias-utilizadas)
3. [Passo a Passo do Sistema (Com Imagens)](#-passo-a-passo-do-sistema)
   - [Módulo do Colaborador (Funcionário)](#1-módulo-do-colaborador-funcionário)
   - [Módulo do Administrador (TI)](#2-módulo-do-administrador-ti)
4. [Arquitetura do Banco de Dados (Cloud Firestore)](#-arquitetura-do-banco-de-dados)
5. [Políticas de Segurança e Governança](#-políticas-de-segurança-e-governança)
6. [Instalação e Execução Local](#-instalação-e-execução-local)
7. [Fluxo de contribuição](#-fluxo-de-contribuição)

---

## 🚀 Visão Geral

O **Helpdesk Embrag e ASBRAS** unifica o atendimento de chamados e o gerenciamento patrimonial das duas empresas. O tenant é determinado pelo domínio corporativo (`embrag.com.br` ou `asbras.org.br`) e os dados permanecem isolados por empresa.

### Destaques do Sistema:
- **Acesso Exclusivo e Isolamento do Estoque:** Controle de acesso baseado em papéis (RBAC) com bloqueio tanto na interface quanto nas regras de segurança do servidor Firestore.
- **Rastreamento Físico e de Custódia:** Saiba em tempo real com quem está cada aparelho, em qual unidade, setor e localização física (sala, estação ou depósito).
- **Termos com Assinatura Eletrônica:** Modelos e marcas por empresa, com protocolos `EMB-TRM-AAAA-...` ou `ASBRAS-TRM-AAAA-...`.
- **Triagem no Kanban com Atribuição Atômica:** Distribuição justa de chamados entre técnicos sem duplicidade de atendimento.
- **Trilha Imutável de Auditoria:** Snapshots auditáveis antes/depois de cada ação para conformidade com a LGPD e governança corporativa.

---

## 🛠 Tecnologias Utilizadas

| Camada | Tecnologia | Finalidade |
| :--- | :--- | :--- |
| **Frontend Framework** | **React 19** | Biblioteca declarativa de componentes reativos e alta performance. |
| **Linguagem** | **TypeScript 7.x** | Tipagem estrita de contratos de dados, interfaces e validações. |
| **Estilização & UI** | **Tailwind CSS v4** | Design responsivo, temas Claro/Escuro e microinterações polidas. |
| **Ícones** | **Lucide React** | Conjunto coeso de ícones vetoriais modernos. |
| **Banco de Dados** | **Google Cloud Firestore** | Banco de dados NoSQL em tempo real para chamados, estoque, termos e auditoria. |
| **Autenticação** | **Firebase Auth & Google Workspace** | Single Sign-On (SSO) com validação dos domínios `@embrag.com.br` e `@asbras.org.br`. |
| **Assinatura Eletrônica** | **HTML5 Canvas API** | Captura da assinatura em PNG e vínculo ao destinatário autenticado. |
| **Tratamento de Imagens** | **WebP Canvas Compressor** | Otimização e compressão client-side de fotos para salvar direto no documento. |
| **Build & Dev Server** | **Vite 8** | Inicialização instantânea e empacotamento otimizado. |

---

## 📖 Passo a Passo do Sistema

### 1. Módulo do Colaborador (Funcionário)

<p align="center">
  <img src="src/assets/images/manual_usuario_hero_1794498907075.jpg" alt="Colaborador utilizando o Helpdesk" width="750px" style="border-radius: 12px;" />
</p>

#### Passo 1.1: Acesso Corporativo com Google SSO
- O colaborador acessa o portal e clica em **"Entrar com Google"**.
- O sistema aceita contas `@embrag.com.br` e `@asbras.org.br` e identifica o tenant pelo domínio corporativo.

#### Passo 1.2: Abertura de Chamado de Suporte
- Clique em **"+ Novo Chamado"**.
- Preencha o formulário informando a categoria (*Hardware, Software, Rede, Acessos*), a prioridade e a descrição do problema.
- Um número de ticket sequencial é emitido (ex: `TKT-2026-0042`) e o prazo limite de SLA é calculado no ato.

<p align="center">
  <img src="src/assets/images/step_abrir_chamado_1794498920326.jpg" alt="Formulário de Abertura de Chamado" width="650px" style="border-radius: 12px; border: 1px solid #cbd5e1;" />
</p>

#### Passo 1.3: Acompanhamento e Notificações
- O colaborador acompanha o andamento na fila em tempo real (*Aberto*, *Em Atendimento*, *Resolvido*).
- O sino de notificações na barra superior alerta sobre novas mensagens e respostas da equipe técnica.

#### Passo 1.4: Assinatura do Termo de Recebimento de Equipamento
- Ao receber um notebook, monitor ou smartphone, o colaborador visualiza a minuta do termo com protocolo oficial.
- A assinatura manuscrita é feita diretamente na tela com o dedo ou com o mouse.

<p align="center">
  <img src="src/assets/images/step_entrega_assinatura_1794498920594.jpg" alt="Coleta de Assinatura Eletrônica no Canvas" width="650px" style="border-radius: 12px; border: 1px solid #cbd5e1;" />
</p>

---

### 2. Módulo do Administrador (TI)

#### Passo 2.1: Triagem de Chamados no Quadro Kanban
- Os técnicos e administradores visualizam as demandas organizadas em colunas visuais.
- Com um clique em **"Assumir"**, o técnico assume a responsabilidade formal pela demanda.
- Suporte a **Notas Técnicas Internas**: diagnósticos confidenciais visíveis apenas para a equipe de TI.

<p align="center">
  <img src="src/assets/images/step_kanban_triagem_1794498933772.jpg" alt="Quadro Kanban de Atendimento" width="650px" style="border-radius: 12px; border: 1px solid #cbd5e1;" />
</p>

#### Passo 2.2: Estoque Tecnológico – Cadastro e Visualização em Cartões
- Aba restrita exclusivamente a administradores, agrupando equipamentos em quatro estados:
  - 🟢 **Disponíveis:** Prontos para entrega no depósito de TI.
  - 🔵 **Em Uso:** Vinculados a colaboradores com localização física cadastrada.
  - 🟠 **Em Manutenção:** Equipamentos com avarias em assistência técnica.
  - ⚫ **Baixados:** Bens desativados preservados para fins de auditoria contábil.

<p align="center">
  <img src="src/assets/images/step_estoque_cards_1794498933945.jpg" alt="Quadro de Cartões do Estoque Tecnológico" width="650px" style="border-radius: 12px; border: 1px solid #cbd5e1;" />
</p>

#### Passo 2.3: Movimentações de Custódia (Entrega e Devolução)
- **Entrega:** Seleciona o colaborador e define a localização física obrigatória (Unidade, Setor e Sala/Estação). Gera o termo para assinatura.
- **Devolução:** Desvincula o responsável anterior e **exige o preenchimento manual da nova localização física de guarda** no estoque.
- **Rastreabilidade:** Cada movimentação é registrada de forma imutável em `/inventory_movements`.

---

## 🗄 Arquitetura do Banco de Dados

O banco de dados é operado no **Cloud Firestore**. Projeto e database ID são definidos pela configuração Firebase do ambiente; confira `firebase-applet-config.json` antes de executar em um ambiente próprio.

```
===================================================================================
                   MAPEAMENTO DE ENTIDADES E RELACIONAMENTOS (DER)
===================================================================================

  [ USERS / SSO ] (email, role: admin | agent | employee)
        │
        ├───────────────────────────────────────────────────────┐
   1:N  │                                                  1:N  │
        ▼                                                       ▼
  ┌───────────────────────────┐           ┌───────────────────────────────────────┐
  │ /tickets                  │           │ /inventory                            │
  │ • PK: id (tkt-...)        │           │ • PK: id (docId)                      │
  │ • UK: code (TKT-001)      │           │ • UK: internalCode (Código único)     │
  │ • FK: requesterEmail      │           │ • SK: assetTag (Nº Patrimônio)        │
  │ • FK: assignedToEmail     │           │ • SK: serialNumber (Nº Série)         │
  │ • priority, status, slaDue│           │ • FK: assignedTo.assignedToEmail      │
  └─────────────┬─────────────┘           │ • category, status, condition, photos │
                │ 1:N                     └───────────────────┬───────────────────┘
                ▼                                             │ 1:N
  ┌───────────────────────────┐                               ▼
  │ /tickets/{id}/comments    │           ┌───────────────────────────────────────┐
  │ • PK: id (cmt-...)        │           │ /inventory_movements                  │
  │ • FK: ticketId            │           │ • PK: id (mov-...)                    │
  │ • FK: authorEmail         │           │ • FK: equipmentId                     │
  │ • isInternal (true/false) │           │ • FK: deliveryTermId ──────────────┐  │
  └───────────────────────────┘           │ • FK: performedByEmail (Admin)     │  │
                                          │ • previousResponsible/Location     │  │
                                          └────────────────────────────────────┼──┘
                                                                 1:1 (entrega) │
                                                                               ▼
                                          ┌───────────────────────────────────────┐
                                          │ /delivery_terms                       │
                                          │ • PK: id (term-...)                   │
                                          │ • UK: protocol (EMB-TRM-...)          │
                                          │ • FK: equipmentId, recipientEmail     │
                                          │ • tenantDomain, signerEmail           │
                                          │ • signatureDataUrl (Canvas PNG)       │
                                          └───────────────────────────────────────┘
```

---

## 🛡 Políticas de Segurança e Governança

As regras do Firestore (`firestore.rules`) implementam a seguinte matriz de proteção:
1. **Estoque Tecnológico:** Leitura permitida à equipe de TI (`admin` e `agent`) do mesmo tenant; criação e edição restritas a `admin`; exclusão negada.
2. **Imutabilidade em Logs:** As coleções `/inventory_movements` e `/audit_logs` possuem a diretiva estrita `allow update, delete: if false;`. Nenhuma movimentação ou registro de log pode ser alterado ou apagado.
3. **Fotos do Estoque:** As imagens opcionais dos equipamentos são redimensionadas e convertidas em WebP no navegador antes de serem salvas no Firestore; o fluxo não usa um bucket de imagens.

---

## 💻 Instalação e Execução Local

### Pré-requisitos
- **Node.js:** Versão 24, a mesma validada no CI.
- **NPM:** Incluído com o Node.js.

### 1. Clonar o Repositório
```bash
git clone https://github.com/embrag/Sistema-de-Helpdesk.git
cd Sistema-de-Helpdesk
```

### 2. Instalar as Dependências
```bash
npm ci
```

### 3. Configurar Firebase
O frontend usa `firebase-applet-config.json` como configuração cliente do Firebase. Ao configurar outro projeto, substitua esses valores pelos dados da aplicação Web correspondente e configure as restrições de API e domínio no Google Cloud. Essa configuração cliente não é uma credencial de conta de serviço; nunca adicione chaves privadas, arquivos de service account ou segredos ao repositório. O projeto não requer `GEMINI_API_KEY` nem `APP_URL`.

### 4. Executar em Modo de Desenvolvimento
```bash
npm run dev
```
O sistema estará disponível em: `http://localhost:3000`.

### 5. Compilar para Produção
```bash
npm run build
```

---

## 🔀 Fluxo de contribuição

Consulte o [guia de publicação, monitoramento e recuperação](docs/operacao.md) para investigar falhas ou reverter uma versão.

1. Crie uma branch a partir de `main` (`git switch -c feat/minha-alteracao`).
2. Execute `npm run lint`, os testes aplicáveis e `npm run build`.
3. Envie a branch (`git push -u origin feat/minha-alteracao`) e abra um pull request para `main`.
4. Aguarde as verificações de CI. O fluxo de publicação usa o artefato validado e envia apenas `dist/`; regras do Firestore são implantadas separadamente.

---

<div align="center">
  <sub>Desenvolvido para o atendimento de TI da Embrag e da ASBRAS, com isolamento por empresa e governança corporativa.</sub>
</div>
