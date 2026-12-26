# stock_controll_poc — Leitor de Código de Barras (PWA)

> **Aviso:** Este projeto é apenas uma **Prova de Conceito (POC)** criada para validar a leitura de códigos de barras pela câmera do celular e o enriquecimento de dados de produtos via APIs gratuitas. Ele servirá de base para um futuro aplicativo completo de **controle de estoque doméstico**.

🔗 **Demo (GitHub Pages):** https://danoliveira99.github.io/stock_controll_poc/

---

## O que esta POC faz

Esta aplicação é um **PWA (Progressive Web App)** 100% estático, sem servidor e com **custo zero**, projetado para rodar direto no navegador de celulares **Android** e **iPhone**:

1. **Leitura de código de barras pela câmera (100% local):**
   - Utiliza a biblioteca open-source [`html5-qrcode`](https://github.com/mebjas/html5-qrcode) rodando localmente no navegador (usa a API nativa `BarcodeDetector` quando disponível no Android e faz fallback automático para ZXing no iOS/Safari).
   - Suporta formatos comuns de varejo (`EAN-13`, `EAN-8`, `UPC-A`, `UPC-E`, `CODE-128`, `CODE-39`, `ITF` e `QR Code`).
   - Inclui controle de **lanterna** (quando suportado pelo aparelho) e opção de **ler código a partir de uma foto**.

2. **Consulta de produtos em cascata (APIs gratuitas):**
   Ao identificar um código de barras, o app busca as informações na seguinte ordem:
   1. **Cache local (`localStorage`):** consulta primeiro os produtos já salvos no navegador para resposta instantânea.
   2. **Open Food Facts** (`world.openfoodfacts.org`) — foco em alimentos e bebidas.
   3. **Open Products Facts** (`world.openproductsfacts.org`) — itens gerais/não alimentícios.
   4. **Open Beauty Facts** (`world.openbeautyfacts.org`) — itens de higiene e cuidados pessoais.

3. **Exibição padronizada com fallback:**
   - Exibe **foto**, **marca**, **nome do produto**, **código EAN** e a **fonte** da informação.
   - Caso a marca ou o nome não estejam disponíveis na API, exibe `n/a`.
   - Caso o produto não tenha foto (ou a imagem falhe ao carregar), exibe um ícone de imagem indisponível.
   - Permite **editar** rapidamente os dados de qualquer produto salvo.

4. **Cadastro manual quando não encontrado:**
   - Se o código não for localizado em nenhuma das APIs, o app abre uma **modal** solicitando a **marca** e o **nome do produto**.

5. **Persistência temporária no navegador:**
   - Todos os produtos consultados ou cadastrados manualmente ficam salvos no `localStorage` do navegador, funcionando como cache local e histórico de leituras.

---

## Estrutura do projeto

```text
stock_controll_poc/
├── index.html                 # Interface mobile-first e modal de cadastro manual
├── styles.css                 # Estilos (tema escuro, responsivo para Android/iOS)
├── app.js                     # Scanner de câmera, cascata de APIs e cache localStorage
├── manifest.json              # Manifesto PWA (instalação na tela inicial)
├── sw.js                      # Service Worker (cache offline e atualização network-first)
├── icons/                     # Ícones do PWA (192x192 e 512x512)
└── vendor/html5-qrcode.min.js # Biblioteca local de decodificação de códigos de barras
```

---

## Como usar no celular

1. Acesse https://danoliveira99.github.io/stock_controll_poc/ pelo Chrome (Android) ou Safari (iPhone). *(HTTPS é obrigatório para o navegador liberar a câmera.)*
2. Opcionalmente, instale na tela inicial:
   - **Android (Chrome):** Menu `⋮` → **Instalar app** / **Adicionar à tela inicial**.
   - **iPhone (Safari):** Botão **Compartilhar** → **Adicionar à Tela de Início**.
3. Toque em **Abrir câmera e escanear** e aponte para o código de barras de um produto.

---

## Próximos passos (visão do aplicativo futuro)

- Controle de quantidades (**entrada e saída** de estoque) e histórico de movimentações.
- Definição de **estoque mínimo** e geração automática de **lista de compras**.
- Controle opcional de **data de validade** para itens perecíveis.
- Integração futura com leitura em lote via **QR Code de Nota Fiscal (NFC-e / SAT)**.
- Persistência em banco de dados (IndexedDB / sincronização em nuvem gratuita).
