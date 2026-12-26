(() => {
  const PRODUCTS_STORAGE_KEY = "estoque_poc_products_v1";
  const MAX_LIST_ITEMS = 30;

  const FREE_APIS = [
    {
      name: "Open Food Facts",
      url: (ean) =>
        `https://world.openfoodfacts.org/api/v2/product/${encodeURIComponent(ean)}.json?fields=code,status,product_name,product_name_pt,brands,image_front_small_url,image_front_url,image_url`
    },
    {
      name: "Open Products Facts",
      url: (ean) =>
        `https://world.openproductsfacts.org/api/v2/product/${encodeURIComponent(ean)}.json?fields=code,status,product_name,product_name_pt,brands,image_front_small_url,image_front_url,image_url`
    },
    {
      name: "Open Beauty Facts",
      url: (ean) =>
        `https://world.openbeautyfacts.org/api/v2/product/${encodeURIComponent(ean)}.json?fields=code,status,product_name,product_name_pt,brands,image_front_small_url,image_front_url,image_url`
    }
  ];

  // Elementos principais
  const btnToggleCamera = document.getElementById("btnToggleCamera");
  const btnToggleLabel = document.getElementById("btnToggleLabel");
  const btnTorch = document.getElementById("btnTorch");
  const fileInput = document.getElementById("fileInput");
  const scannerContainer = document.getElementById("scannerContainer");
  const statusMessage = document.getElementById("statusMessage");
  const httpsWarning = document.getElementById("httpsWarning");

  // Loading
  const loadingCard = document.getElementById("loadingCard");
  const loadingEan = document.getElementById("loadingEan");

  // Card de resultado do produto
  const resultCard = document.getElementById("resultCard");
  const resultSource = document.getElementById("resultSource");
  const resultFormat = document.getElementById("resultFormat");
  const productPhoto = document.getElementById("productPhoto");
  const brokenPhotoFallback = document.getElementById("brokenPhotoFallback");
  const productBrand = document.getElementById("productBrand");
  const productName = document.getElementById("productName");
  const resultCode = document.getElementById("resultCode");
  const btnCopy = document.getElementById("btnCopy");
  const btnEditProduct = document.getElementById("btnEditProduct");
  const btnScanAgain = document.getElementById("btnScanAgain");

  // Lista de produtos salvos
  const historySection = document.getElementById("historySection");
  const savedCount = document.getElementById("savedCount");
  const historyList = document.getElementById("historyList");
  const btnClearHistory = document.getElementById("btnClearHistory");

  // Modal de cadastro/edição manual
  const productModal = document.getElementById("productModal");
  const modalTitle = document.getElementById("modalTitle");
  const modalSubtitle = document.getElementById("modalSubtitle");
  const modalEanCode = document.getElementById("modalEanCode");
  const manualProductForm = document.getElementById("manualProductForm");
  const inputBrand = document.getElementById("inputBrand");
  const inputName = document.getElementById("inputName");
  const btnCloseModal = document.getElementById("btnCloseModal");
  const btnCancelModal = document.getElementById("btnCancelModal");

  let html5QrCode = null;
  let isScanning = false;
  let torchOn = false;
  let currentProduct = null;
  let pendingModalState = null;

  // Registra Service Worker
  if ("serviceWorker" in navigator) {
    window.addEventListener("load", () => {
      navigator.serviceWorker.register("./sw.js").catch(() => {});
    });
  }

  // Avisa sobre HTTPS se necessário
  if (!window.isSecureContext && location.hostname !== "localhost" && location.hostname !== "127.0.0.1") {
    httpsWarning.classList.remove("hidden");
  }

  function setStatus(text, isError = false) {
    statusMessage.textContent = text;
    statusMessage.classList.toggle("error", isError);
  }

  function cleanValue(val) {
    if (typeof val !== "string") return "";
    return val.trim();
  }

  function displayOrNA(val) {
    const cleaned = cleanValue(val);
    return cleaned ? cleaned : "n/a";
  }

  function playBeep() {
    try {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return;
      const ctx = new AudioCtx();
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(1200, ctx.currentTime);
      gain.gain.setValueAtTime(0.08, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.12);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start();
      osc.stop(ctx.currentTime + 0.12);
    } catch {
      // Ignora bloqueios de áudio
    }
  }

  // --- Armazenamento local (localStorage) ---
  function loadProductsMap() {
    try {
      return JSON.parse(localStorage.getItem(PRODUCTS_STORAGE_KEY) || "{}");
    } catch {
      return {};
    }
  }

  function saveProductsMap(map) {
    try {
      localStorage.setItem(PRODUCTS_STORAGE_KEY, JSON.stringify(map));
    } catch {
      setStatus("Não foi possível salvar no armazenamento local.", true);
    }
  }

  function getCachedProduct(ean) {
    const map = loadProductsMap();
    return map[ean] || null;
  }

  function upsertProduct(product) {
    const map = loadProductsMap();
    map[product.ean] = {
      ...product,
      updatedAt: Date.now()
    };
    saveProductsMap(map);
    renderSavedProducts();
    return map[product.ean];
  }

  // --- Consulta em cascata nas APIs gratuitas ---
  async function fetchFromFreeApis(ean) {
    for (const api of FREE_APIS) {
      try {
        const controller = new AbortController();
        const timeout = setTimeout(() => controller.abort(), 7000);
        const res = await fetch(api.url(ean), { signal: controller.signal });
        clearTimeout(timeout);

        if (!res.ok) continue;
        const data = await res.json();

        if (data && data.status === 1 && data.product) {
          const p = data.product;
          const name = cleanValue(p.product_name_pt) || cleanValue(p.product_name);
          const brand = cleanValue(p.brands);
          const imageUrl =
            cleanValue(p.image_front_small_url) ||
            cleanValue(p.image_front_url) ||
            cleanValue(p.image_url);

          return {
            ean,
            brand: brand || "n/a",
            name: name || "n/a",
            imageUrl: imageUrl || "",
            source: api.name
          };
        }
      } catch {
        // Tenta a próxima API em caso de falha ou timeout
      }
    }
    return null;
  }

  async function handleBarcodeDetected(ean, formatName) {
    const normalizedEan = cleanValue(ean);
    if (!normalizedEan) return;

    resultCard.classList.add("hidden");

    // 1. Verifica cache local primeiro
    const cached = getCachedProduct(normalizedEan);
    if (cached) {
      const updated = upsertProduct({ ...cached, format: formatName || cached.format || "EAN" });
      showProductCard(updated, "Cache local");
      setStatus("Produto carregado do cache local.");
      return;
    }

    // 2. Consulta nas APIs gratuitas
    loadingEan.textContent = normalizedEan;
    loadingCard.classList.remove("hidden");
    setStatus("Buscando informações do produto na API...");

    const found = await fetchFromFreeApis(normalizedEan);
    loadingCard.classList.add("hidden");

    if (found) {
      const saved = upsertProduct({
        ...found,
        format: formatName || "EAN"
      });
      showProductCard(saved, saved.source);
      setStatus(`Produto encontrado via ${saved.source} e salvo localmente.`);
    } else {
      setStatus("Produto não encontrado nas APIs. Cadastre manualmente.");
      openProductModal({
        ean: normalizedEan,
        format: formatName || "EAN",
        isEdit: false
      });
    }
  }

  // --- Exibição do card de produto ---
  function renderPhoto(imageUrl) {
    productPhoto.onerror = null;
    productPhoto.onload = null;

    if (!cleanValue(imageUrl)) {
      productPhoto.classList.add("hidden");
      productPhoto.removeAttribute("src");
      brokenPhotoFallback.classList.remove("hidden");
      return;
    }

    brokenPhotoFallback.classList.add("hidden");
    productPhoto.classList.remove("hidden");

    productPhoto.onerror = () => {
      productPhoto.classList.add("hidden");
      brokenPhotoFallback.classList.remove("hidden");
    };

    productPhoto.src = imageUrl;
  }

  function showProductCard(product, sourceLabel) {
    currentProduct = product;
    resultSource.textContent = sourceLabel || product.source || "Local";
    resultFormat.textContent = product.format || "EAN";
    productBrand.textContent = displayOrNA(product.brand);
    productName.textContent = displayOrNA(product.name);
    resultCode.textContent = product.ean;
    renderPhoto(product.imageUrl);

    btnCopy.textContent = "Copiar EAN";
    resultCard.classList.remove("hidden");
  }

  // --- Modal de cadastro / edição ---
  function openProductModal({ ean, format, isEdit, existing }) {
    pendingModalState = { ean, format, isEdit, existing: existing || null };
    modalEanCode.textContent = ean;

    if (isEdit && existing) {
      modalTitle.textContent = "Editar produto";
      modalSubtitle.textContent = "Ajuste a marca ou o nome salvo localmente para este código:";
      inputBrand.value = existing.brand && existing.brand !== "n/a" ? existing.brand : "";
      inputName.value = existing.name && existing.name !== "n/a" ? existing.name : "";
    } else {
      modalTitle.textContent = "Produto não encontrado";
      modalSubtitle.textContent =
        "Não encontramos este código nas APIs gratuitas. Informe a marca e o nome para salvar no aparelho:";
      inputBrand.value = "";
      inputName.value = "";
    }

    productModal.classList.remove("hidden");
    setTimeout(() => inputBrand.focus(), 60);
  }

  function closeProductModal() {
    productModal.classList.add("hidden");
    pendingModalState = null;
  }

  manualProductForm.addEventListener("submit", (event) => {
    event.preventDefault();
    if (!pendingModalState) return;

    const brandVal = cleanValue(inputBrand.value) || "n/a";
    const nameVal = cleanValue(inputName.value) || "n/a";
    const existing = pendingModalState.existing;

    const saved = upsertProduct({
      ean: pendingModalState.ean,
      format: pendingModalState.format || "EAN",
      brand: brandVal,
      name: nameVal,
      imageUrl: existing ? existing.imageUrl || "" : "",
      source: pendingModalState.isEdit && existing ? existing.source || "Manual" : "Manual"
    });

    closeProductModal();
    showProductCard(saved, saved.source);
    setStatus("Produto salvo no armazenamento local!");
  });

  btnCloseModal.addEventListener("click", closeProductModal);
  btnCancelModal.addEventListener("click", closeProductModal);
  productModal.addEventListener("click", (event) => {
    if (event.target === productModal) closeProductModal();
  });

  // --- Lista de produtos salvos ---
  function createBrokenMiniSvg() {
    return `<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
      <rect x="3" y="3" width="18" height="18" rx="2" ry="2"></rect>
      <path d="M21 15l-5-5L5 21"></path>
      <line x1="2" y1="2" x2="22" y2="22"></line>
    </svg>`;
  }

  function renderSavedProducts() {
    const map = loadProductsMap();
    const items = Object.values(map)
      .sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0))
      .slice(0, MAX_LIST_ITEMS);

    savedCount.textContent = String(items.length);

    if (!items.length) {
      historySection.classList.add("hidden");
      historyList.innerHTML = "";
      return;
    }

    historySection.classList.remove("hidden");
    historyList.innerHTML = "";

    for (const item of items) {
      const li = document.createElement("li");
      li.className = "history-item";

      const thumb = document.createElement("div");
      thumb.className = "history-thumb";

      if (cleanValue(item.imageUrl)) {
        const img = document.createElement("img");
        img.src = item.imageUrl;
        img.alt = "";
        img.onerror = () => {
          thumb.innerHTML = createBrokenMiniSvg();
        };
        thumb.appendChild(img);
      } else {
        thumb.innerHTML = createBrokenMiniSvg();
      }

      const textWrap = document.createElement("div");
      textWrap.className = "history-text";

      const titleEl = document.createElement("div");
      titleEl.className = "history-name";
      titleEl.textContent = `${displayOrNA(item.name)} — ${displayOrNA(item.brand)}`;

      const metaEl = document.createElement("div");
      metaEl.className = "history-meta";
      metaEl.textContent = `${item.ean} • ${item.source || "Local"}`;

      textWrap.appendChild(titleEl);
      textWrap.appendChild(metaEl);

      li.appendChild(thumb);
      li.appendChild(textWrap);

      li.addEventListener("click", () => {
        showProductCard(item, "Cache local");
        setStatus("Produto selecionado do histórico local.");
      });

      historyList.appendChild(li);
    }
  }

  // --- Scanner (html5-qrcode) ---
  function getSupportedFormats() {
    if (typeof Html5QrcodeSupportedFormats === "undefined") return undefined;
    return [
      Html5QrcodeSupportedFormats.EAN_13,
      Html5QrcodeSupportedFormats.EAN_8,
      Html5QrcodeSupportedFormats.UPC_A,
      Html5QrcodeSupportedFormats.UPC_E,
      Html5QrcodeSupportedFormats.CODE_128,
      Html5QrcodeSupportedFormats.CODE_39,
      Html5QrcodeSupportedFormats.ITF,
      Html5QrcodeSupportedFormats.QR_CODE
    ];
  }

  function ensureScannerInstance() {
    if (!html5QrCode) {
      html5QrCode = new Html5Qrcode("reader", {
        formatsToSupport: getSupportedFormats(),
        experimentalFeatures: {
          useBarCodeDetectorIfSupported: true
        },
        verbose: false
      });
    }
    return html5QrCode;
  }

  function updateToggleButton(scanning) {
    if (scanning) {
      btnToggleCamera.classList.remove("btn-primary");
      btnToggleCamera.classList.add("btn-danger");
      btnToggleLabel.textContent = "Fechar câmera";
    } else {
      btnToggleCamera.classList.remove("btn-danger");
      btnToggleCamera.classList.add("btn-primary");
      btnToggleLabel.textContent = "Abrir câmera e escanear";
    }
  }

  async function checkTorchSupport() {
    try {
      const caps = html5QrCode.getRunningTrackCameraCapabilities();
      if (caps && caps.torchFeature && caps.torchFeature().isSupported()) {
        btnTorch.classList.remove("hidden");
        torchOn = false;
        btnTorch.textContent = "🔦 Lanterna";
      } else {
        btnTorch.classList.add("hidden");
      }
    } catch {
      btnTorch.classList.add("hidden");
    }
  }

  async function startCamera() {
    if (isScanning) return;
    if (typeof Html5Qrcode === "undefined") {
      setStatus("Biblioteca do leitor não carregada.", true);
      return;
    }

    setStatus("Abrindo câmera traseira...");
    btnToggleCamera.disabled = true;
    scannerContainer.classList.remove("hidden");

    const scanner = ensureScannerInstance();
    const config = {
      fps: 12,
      qrbox: (viewfinderWidth, viewfinderHeight) => {
        const width = Math.min(Math.floor(viewfinderWidth * 0.85), 340);
        const height = Math.min(Math.floor(viewfinderHeight * 0.42), 150);
        return { width: Math.max(width, 200), height: Math.max(height, 100) };
      },
      aspectRatio: 1.333,
      disableFlip: false
    };

    try {
      await scanner.start(
        { facingMode: "environment" },
        config,
        onScanSuccess,
        () => {}
      );
      isScanning = true;
      updateToggleButton(true);
      setStatus("Câmera ativa. Aponte para o código de barras.");
      await checkTorchSupport();
    } catch (err) {
      scannerContainer.classList.add("hidden");
      const msg = err && err.message ? err.message : String(err);
      if (msg.includes("Permission") || msg.includes("NotAllowedError")) {
        setStatus("Permissão de câmera negada. Libere o acesso nas configurações do navegador.", true);
      } else if (msg.includes("NotFoundError")) {
        setStatus("Nenhuma câmera encontrada neste dispositivo.", true);
      } else {
        setStatus("Não foi possível abrir a câmera: " + msg, true);
      }
    } finally {
      btnToggleCamera.disabled = false;
    }
  }

  async function stopCamera() {
    if (!isScanning || !html5QrCode) return;
    btnToggleCamera.disabled = true;
    try {
      await html5QrCode.stop();
    } catch {
      // Ignora erro caso já tenha parado
    } finally {
      isScanning = false;
      torchOn = false;
      btnTorch.classList.add("hidden");
      scannerContainer.classList.add("hidden");
      updateToggleButton(false);
      btnToggleCamera.disabled = false;
    }
  }

  async function onScanSuccess(decodedText, decodedResult) {
    if (!decodedText) return;

    if (navigator.vibrate) {
      navigator.vibrate(80);
    }
    playBeep();

    const formatName = decodedResult?.result?.format?.formatName || "EAN";
    await stopCamera();
    await handleBarcodeDetected(decodedText, formatName);
  }

  async function copyText(text, buttonEl) {
    try {
      await navigator.clipboard.writeText(text);
      if (buttonEl) {
        const original = buttonEl.textContent;
        buttonEl.textContent = "Copiado!";
        setTimeout(() => {
          buttonEl.textContent = original;
        }, 1500);
      }
    } catch {
      setStatus("Não foi possível copiar automaticamente.", true);
    }
  }

  // --- Eventos dos botões ---
  btnToggleCamera.addEventListener("click", () => {
    if (isScanning) {
      stopCamera().then(() => setStatus("Câmera fechada."));
    } else {
      startCamera();
    }
  });

  btnTorch.addEventListener("click", async () => {
    if (!isScanning || !html5QrCode) return;
    try {
      const caps = html5QrCode.getRunningTrackCameraCapabilities();
      const torch = caps.torchFeature();
      torchOn = !torchOn;
      await torch.apply(torchOn);
      btnTorch.textContent = torchOn ? "🔦 Desligar lanterna" : "🔦 Lanterna";
    } catch {
      setStatus("Não foi possível alternar a lanterna.", true);
    }
  });

  fileInput.addEventListener("change", async (event) => {
    const file = event.target.files && event.target.files[0];
    if (!file) return;

    await stopCamera();
    setStatus("Analisando imagem...");

    try {
      const scanner = ensureScannerInstance();
      const decoded = await scanner.scanFileV2(file, false);
      const formatName = decoded.result?.format?.formatName || "EAN";
      await handleBarcodeDetected(decoded.decodedText, formatName);
    } catch {
      setStatus("Nenhum código de barras identificado nessa imagem. Tente outra foto com mais foco.", true);
    } finally {
      fileInput.value = "";
    }
  });

  btnCopy.addEventListener("click", () => {
    if (currentProduct?.ean) copyText(currentProduct.ean, btnCopy);
  });

  btnEditProduct.addEventListener("click", () => {
    if (!currentProduct) return;
    openProductModal({
      ean: currentProduct.ean,
      format: currentProduct.format,
      isEdit: true,
      existing: currentProduct
    });
  });

  btnScanAgain.addEventListener("click", () => {
    startCamera();
  });

  btnClearHistory.addEventListener("click", () => {
    saveProductsMap({});
    renderSavedProducts();
    resultCard.classList.add("hidden");
    currentProduct = null;
    setStatus("Cache local limpo.");
  });

  renderSavedProducts();
})();
