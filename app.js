(() => {
  const HISTORY_KEY = "estoque_poc_scan_history";
  const MAX_HISTORY = 15;

  const btnToggleCamera = document.getElementById("btnToggleCamera");
  const btnToggleLabel = document.getElementById("btnToggleLabel");
  const btnTorch = document.getElementById("btnTorch");
  const fileInput = document.getElementById("fileInput");
  const scannerContainer = document.getElementById("scannerContainer");
  const statusMessage = document.getElementById("statusMessage");
  const httpsWarning = document.getElementById("httpsWarning");

  const resultCard = document.getElementById("resultCard");
  const resultCode = document.getElementById("resultCode");
  const resultFormat = document.getElementById("resultFormat");
  const btnCopy = document.getElementById("btnCopy");
  const btnScanAgain = document.getElementById("btnScanAgain");

  const historySection = document.getElementById("historySection");
  const historyList = document.getElementById("historyList");
  const btnClearHistory = document.getElementById("btnClearHistory");

  let html5QrCode = null;
  let isScanning = false;
  let torchOn = false;
  let lastCode = "";

  // Registra Service Worker para funcionar como PWA instalável e offline
  if ("serviceWorker" in navigator) {
    window.addEventListener("load", () => {
      navigator.serviceWorker.register("./sw.js").catch(() => {});
    });
  }

  // Avisa caso esteja em HTTP inseguro (câmera exige HTTPS no celular)
  if (!window.isSecureContext && location.hostname !== "localhost" && location.hostname !== "127.0.0.1") {
    httpsWarning.classList.remove("hidden");
  }

  function setStatus(text, isError = false) {
    statusMessage.textContent = text;
    statusMessage.classList.toggle("error", isError);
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
      // Ignora bloqueios de áudio do navegador
    }
  }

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

    const formatName =
      decodedResult?.result?.format?.formatName || "CÓDIGO";

    await stopCamera();
    showResult(decodedText, formatName);
    addToHistory(decodedText, formatName);
    setStatus("Código lido com sucesso!");
  }

  function showResult(code, formatName) {
    lastCode = code;
    resultCode.textContent = code;
    resultFormat.textContent = formatName;
    resultCard.classList.remove("hidden");
    btnCopy.textContent = "Copiar número";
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
      setStatus("Não foi possível copiar automaticamente. Selecione o número acima.", true);
    }
  }

  function loadHistory() {
    try {
      return JSON.parse(localStorage.getItem(HISTORY_KEY) || "[]");
    } catch {
      return [];
    }
  }

  function saveHistory(items) {
    try {
      localStorage.setItem(HISTORY_KEY, JSON.stringify(items));
    } catch {
      // Ignora erro de quota
    }
  }

  function addToHistory(code, format) {
    const items = loadHistory().filter((item) => item.code !== code);
    items.unshift({
      code,
      format,
      time: new Date().toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })
    });
    saveHistory(items.slice(0, MAX_HISTORY));
    renderHistory();
  }

  function renderHistory() {
    const items = loadHistory();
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
      li.innerHTML = `
        <div>
          <div class="history-code"></div>
          <div class="history-meta"></div>
        </div>
        <span class="history-copy">Copiar</span>
      `;
      li.querySelector(".history-code").textContent = item.code;
      li.querySelector(".history-meta").textContent = `${item.format} • ${item.time}`;
      li.addEventListener("click", () => {
        showResult(item.code, item.format);
        copyText(item.code, li.querySelector(".history-copy"));
      });
      historyList.appendChild(li);
    }
  }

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
      showResult(decoded.decodedText, decoded.result?.format?.formatName || "CÓDIGO");
      addToHistory(decoded.decodedText, decoded.result?.format?.formatName || "CÓDIGO");
      setStatus("Código lido da imagem!");
    } catch {
      setStatus("Nenhum código de barras identificado nessa imagem. Tente outra foto com mais foco.", true);
    } finally {
      fileInput.value = "";
    }
  });

  btnCopy.addEventListener("click", () => {
    if (lastCode) copyText(lastCode, btnCopy);
  });

  btnScanAgain.addEventListener("click", () => {
    startCamera();
  });

  btnClearHistory.addEventListener("click", () => {
    saveHistory([]);
    renderHistory();
  });

  renderHistory();
})();
