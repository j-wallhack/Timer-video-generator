(() => {
    "use strict";

    // --- DOM refs ---
    const canvas = document.getElementById("previewCanvas");
    const ctx = canvas.getContext("2d");
    const container = document.getElementById("canvasContainer");
    const dragHandle = document.getElementById("dragHandle");

    const modeGroup = document.getElementById("modeGroup");
    const startMsInput = document.getElementById("startMs");
    const endMsInput = document.getElementById("endMs");
    const intervalMsInput = document.getElementById("intervalMs");
    const formatInput = document.getElementById("format");
    const formatPresets = document.getElementById("formatPresets");
    const fpsSelect = document.getElementById("fps");
    const resolutionSelect = document.getElementById("resolution");
    const customResRow = document.getElementById("customResRow");
    const customWidthInput = document.getElementById("customWidth");
    const customHeightInput = document.getElementById("customHeight");
    const fontFamilySelect = document.getElementById("fontFamily");
    const fontSizeInput = document.getElementById("fontSize");
    const fontColorInput = document.getElementById("fontColor");
    const fontAlphaSlider = document.getElementById("fontAlpha");
    const btnBold = document.getElementById("btnBold");
    const btnItalic = document.getElementById("btnItalic");
    const textAlignSelect = document.getElementById("textAlign");
    const strokeWidthInput = document.getElementById("strokeWidth");
    const strokeColorInput = document.getElementById("strokeColor");
    const textXInput = document.getElementById("textX");
    const textYInput = document.getElementById("textY");
    const btnCenter = document.getElementById("btnCenter");
    const btnGenerate = document.getElementById("btnGenerate");
    const progressWrap = document.getElementById("progressWrap");
    const progressBar = document.getElementById("progressBar");
    const progressText = document.getElementById("progressText");
    const frameInfo = document.getElementById("frameInfo");
    const btnPrevFrame = document.getElementById("btnPrevFrame");
    const btnNextFrame = document.getElementById("btnNextFrame");
    const btnPlayPause = document.getElementById("btnPlayPause");

    // --- State ---
    let state = {
        mode: "countup",
        startMs: 0,
        endMs: 5000,
        intervalMs: 0,
        format: "{value}ms",
        fps: 60,
        width: 1920,
        height: 1080,
        fontFamily: "Arial",
        fontSize: 72,
        fontColor: "#ffffff",
        fontAlpha: 255,
        fontBold: false,
        fontItalic: false,
        textAlign: "center",
        strokeWidth: 0,
        strokeColor: "#000000",
        textX: 0,
        textY: 0,
    };

    let currentFrame = 0;
    let totalFrames = 0;
    let playing = false;
    let playTimer = null;
    let scale = 1;
    let systemFonts = [];
    const loadedFonts = new Set();

    async function loadBrowserFont(fontName) {
        if (loadedFonts.has(fontName)) return;
        try {
            const url = `/api/font-file?name=${encodeURIComponent(fontName)}`;
            const face = new FontFace(fontName, `url(${url})`);
            const loaded = await face.load();
            document.fonts.add(loaded);
            loadedFonts.add(fontName);
        } catch (e) {
            console.warn("Failed to load font:", fontName, e);
        }
    }

    // --- Format helpers ---
    function formatTimeValue(timeMs, fmt) {
        const negative = timeMs < 0;
        let totalMs = Math.round(Math.abs(timeMs));

        const ms = totalMs % 1000;
        const totalSeconds = Math.floor(totalMs / 1000);
        const s = totalSeconds % 60;
        const totalMinutes = Math.floor(totalSeconds / 60);
        const m = totalMinutes % 60;
        const h = Math.floor(totalMinutes / 60);

        let result = fmt;
        result = result.replace("{value}", String(totalMs));
        result = result.replace("{hh}", String(h).padStart(2, "0"));
        result = result.replace("{h}", String(h));
        result = result.replace("{mm}", String(m).padStart(2, "0"));
        result = result.replace("{m}", String(m));
        result = result.replace("{ss}", String(s).padStart(2, "0"));
        result = result.replace("{s}", String(s));
        result = result.replace("{fff}", String(ms).padStart(3, "0"));
        result = result.replace("{ff}", String(Math.floor(ms / 10)).padStart(2, "0"));
        result = result.replace("{f}", String(Math.floor(ms / 100)));

        return negative ? "-" + result : result;
    }

    function computeDisplayValue(frameIndex) {
        const { fps, mode, startMs, endMs, intervalMs } = state;
        const frameTimeMs = frameIndex * (1000.0 / fps);
        let currentMs;

        if (mode === "countup") {
            currentMs = startMs + frameTimeMs;
            if (endMs !== null) currentMs = Math.min(currentMs, endMs);
        } else {
            currentMs = endMs - frameTimeMs;
            if (startMs !== null) currentMs = Math.max(currentMs, startMs);
        }

        if (intervalMs && intervalMs > 0) {
            if (mode === "countdown") {
                const offset = endMs - currentMs;
                const snapped = Math.floor(offset / intervalMs) * intervalMs;
                currentMs = endMs - snapped;
            } else {
                const offset = currentMs - startMs;
                const snapped = Math.floor(offset / intervalMs) * intervalMs;
                currentMs = startMs + snapped;
            }
        }

        return currentMs;
    }

    function getDurationMs() {
        return Math.abs(state.endMs - state.startMs);
    }

    function getTotalFrames() {
        return Math.max(1, Math.round(getDurationMs() * state.fps / 1000));
    }

    // --- Canvas rendering ---
    function drawCheckerboard() {
        const size = 12;
        const cols = Math.ceil(canvas.width / size);
        const rows = Math.ceil(canvas.height / size);
        for (let r = 0; r < rows; r++) {
            for (let c = 0; c < cols; c++) {
                ctx.fillStyle = (r + c) % 2 === 0 ? "#2a2a2a" : "#1a1a1a";
                ctx.fillRect(c * size, r * size, size, size);
            }
        }
    }

    function getCanvasFontString() {
        let fontStr = "";
        if (state.fontItalic) fontStr += "italic ";
        if (state.fontBold) fontStr += "bold ";
        fontStr += state.fontSize + "px ";
        fontStr += `"${state.fontFamily}", Arial, sans-serif`;
        return fontStr;
    }

    function hexToRgba(hex, alpha) {
        const h = hex.replace("#", "");
        const r = parseInt(h.substring(0, 2), 16);
        const g = parseInt(h.substring(2, 4), 16);
        const b = parseInt(h.substring(4, 6), 16);
        return `rgba(${r},${g},${b},${alpha / 255})`;
    }

    function renderFrame(frameIndex) {
        totalFrames = getTotalFrames();
        const clamped = Math.max(0, Math.min(frameIndex, totalFrames - 1));
        currentFrame = clamped;

        const valueMs = computeDisplayValue(clamped);
        const text = formatTimeValue(valueMs, state.format);

        ctx.clearRect(0, 0, canvas.width, canvas.height);
        drawCheckerboard();

        ctx.save();
        ctx.font = getCanvasFontString();
        ctx.fillStyle = hexToRgba(state.fontColor, state.fontAlpha);

        let textAlignCanvas = state.textAlign;
        if (textAlignCanvas === "center") ctx.textAlign = "center";
        else if (textAlignCanvas === "left") ctx.textAlign = "left";
        else ctx.textAlign = "right";

        ctx.textBaseline = "middle";

        if (state.strokeWidth > 0) {
            ctx.strokeStyle = state.strokeColor;
            ctx.lineWidth = state.strokeWidth * 2;
            ctx.lineJoin = "round";
            ctx.strokeText(text, state.textX, state.textY);
        }

        ctx.fillText(text, state.textX, state.textY);
        ctx.restore();

        const roundedMs = Math.round(valueMs);
        frameInfo.textContent = `Frame ${clamped} / ${totalFrames} | ${roundedMs}ms | ${text}`;

        updateDragHandle();
    }

    function resizeCanvas() {
        const maxW = container.parentElement.clientWidth - 48;
        const maxH = container.parentElement.clientHeight - 80;
        scale = Math.min(maxW / state.width, maxH / state.height, 1);

        canvas.width = state.width;
        canvas.height = state.height;
        canvas.style.width = Math.round(state.width * scale) + "px";
        canvas.style.height = Math.round(state.height * scale) + "px";

        renderFrame(currentFrame);
    }

    // --- Drag handle ---
    function updateDragHandle() {
        const displayX = state.textX * scale;
        const displayY = state.textY * scale;
        dragHandle.style.left = (displayX - 12) + "px";
        dragHandle.style.top = (displayY - 12) + "px";
    }

    let dragging = false;
    let dragStartX, dragStartY, dragOrigX, dragOrigY;

    function onDragStart(e) {
        e.preventDefault();
        dragging = true;
        const rect = canvas.getBoundingClientRect();
        const clientX = e.touches ? e.touches[0].clientX : e.clientX;
        const clientY = e.touches ? e.touches[0].clientY : e.clientY;
        dragStartX = clientX;
        dragStartY = clientY;
        dragOrigX = state.textX;
        dragOrigY = state.textY;
        document.body.style.cursor = "grabbing";
    }

    function onDragMove(e) {
        if (!dragging) return;
        const clientX = e.touches ? e.touches[0].clientX : e.clientX;
        const clientY = e.touches ? e.touches[0].clientY : e.clientY;
        const dx = (clientX - dragStartX) / scale;
        const dy = (clientY - dragStartY) / scale;
        state.textX = Math.round(Math.max(0, Math.min(state.width, dragOrigX + dx)));
        state.textY = Math.round(Math.max(0, Math.min(state.height, dragOrigY + dy)));
        textXInput.value = state.textX;
        textYInput.value = state.textY;
        renderFrame(currentFrame);
    }

    function onDragEnd() {
        dragging = false;
        document.body.style.cursor = "";
    }

    dragHandle.addEventListener("mousedown", onDragStart);
    dragHandle.addEventListener("touchstart", onDragStart);
    document.addEventListener("mousemove", onDragMove);
    document.addEventListener("touchmove", onDragMove);
    document.addEventListener("mouseup", onDragEnd);
    document.addEventListener("touchend", onDragEnd);

    // Also allow clicking on canvas to reposition
    canvas.addEventListener("click", (e) => {
        if (dragging) return;
        const rect = canvas.getBoundingClientRect();
        state.textX = Math.round((e.clientX - rect.left) / scale);
        state.textY = Math.round((e.clientY - rect.top) / scale);
        textXInput.value = state.textX;
        textYInput.value = state.textY;
        renderFrame(currentFrame);
    });

    // --- Event bindings ---
    function readState() {
        state.startMs = parseFloat(startMsInput.value) || 0;
        state.endMs = parseFloat(endMsInput.value) || 0;
        state.intervalMs = parseFloat(intervalMsInput.value) || 0;
        state.format = formatInput.value || "{value}ms";
        state.fps = parseInt(fpsSelect.value) || 60;

        if (resolutionSelect.value === "custom") {
            state.width = parseInt(customWidthInput.value) || 1920;
            state.height = parseInt(customHeightInput.value) || 1080;
        } else {
            const [w, h] = resolutionSelect.value.split("x").map(Number);
            state.width = w;
            state.height = h;
        }

        state.fontFamily = fontFamilySelect.value;
        state.fontSize = parseInt(fontSizeInput.value) || 72;
        state.fontColor = fontColorInput.value;
        state.fontAlpha = parseInt(fontAlphaSlider.value);
        state.textAlign = textAlignSelect.value;
        state.strokeWidth = parseInt(strokeWidthInput.value) || 0;
        state.strokeColor = strokeColorInput.value;
        state.textX = parseInt(textXInput.value) || 0;
        state.textY = parseInt(textYInput.value) || 0;
    }

    function centerText() {
        state.textX = Math.round(state.width / 2);
        state.textY = Math.round(state.height / 2);
        textXInput.value = state.textX;
        textYInput.value = state.textY;
    }

    function onParamChange() {
        readState();
        resizeCanvas();
    }

    function onResolutionChange() {
        readState();
        centerText();
        resizeCanvas();
    }

    function onLightParamChange() {
        readState();
        renderFrame(currentFrame);
    }

    // Mode toggle
    modeGroup.addEventListener("click", (e) => {
        const btn = e.target.closest("[data-value]");
        if (!btn) return;
        modeGroup.querySelectorAll(".btn").forEach(b => b.classList.remove("active"));
        btn.classList.add("active");
        state.mode = btn.dataset.value;
        onLightParamChange();
    });

    // Format presets
    formatPresets.addEventListener("click", (e) => {
        const chip = e.target.closest("[data-fmt]");
        if (!chip) return;
        formatPresets.querySelectorAll(".chip").forEach(c => c.classList.remove("active"));
        chip.classList.add("active");
        formatInput.value = chip.dataset.fmt;
        onLightParamChange();
    });
    formatInput.addEventListener("input", () => {
        formatPresets.querySelectorAll(".chip").forEach(c => c.classList.remove("active"));
        const match = formatPresets.querySelector(`[data-fmt="${formatInput.value}"]`);
        if (match) match.classList.add("active");
        onLightParamChange();
    });

    // Resolution toggle
    resolutionSelect.addEventListener("change", () => {
        customResRow.classList.toggle("hidden", resolutionSelect.value !== "custom");
        onResolutionChange();
    });

    // Bold / Italic toggles
    btnBold.addEventListener("click", () => {
        state.fontBold = !state.fontBold;
        btnBold.classList.toggle("active", state.fontBold);
        onLightParamChange();
    });
    btnItalic.addEventListener("click", () => {
        state.fontItalic = !state.fontItalic;
        btnItalic.classList.toggle("active", state.fontItalic);
        onLightParamChange();
    });

    // Center button
    btnCenter.addEventListener("click", () => {
        state.textX = Math.round(state.width / 2);
        state.textY = Math.round(state.height / 2);
        textXInput.value = state.textX;
        textYInput.value = state.textY;
        renderFrame(currentFrame);
    });

    // All simple inputs
    [startMsInput, endMsInput, intervalMsInput, fontSizeInput, strokeWidthInput].forEach(el => {
        el.addEventListener("input", onLightParamChange);
    });
    [fontColorInput, fontAlphaSlider, strokeColorInput].forEach(el => {
        el.addEventListener("input", onLightParamChange);
    });
    [fpsSelect, textAlignSelect].forEach(el => {
        el.addEventListener("change", onLightParamChange);
    });
    fontFamilySelect.addEventListener("change", async () => {
        readState();
        await loadBrowserFont(state.fontFamily);
        renderFrame(currentFrame);
    });
    [customWidthInput, customHeightInput].forEach(el => {
        el.addEventListener("input", onResolutionChange);
    });
    [textXInput, textYInput].forEach(el => {
        el.addEventListener("input", () => {
            state.textX = parseInt(textXInput.value) || 0;
            state.textY = parseInt(textYInput.value) || 0;
            renderFrame(currentFrame);
        });
    });

    // Frame navigation
    btnPrevFrame.addEventListener("click", () => {
        stopPlayback();
        renderFrame(currentFrame - 1);
    });
    btnNextFrame.addEventListener("click", () => {
        stopPlayback();
        renderFrame(currentFrame + 1);
    });

    function stopPlayback() {
        playing = false;
        if (playTimer) { clearInterval(playTimer); playTimer = null; }
        btnPlayPause.innerHTML = "&#9654;";
    }

    btnPlayPause.addEventListener("click", () => {
        if (playing) {
            stopPlayback();
        } else {
            playing = true;
            btnPlayPause.innerHTML = "&#9646;&#9646;";
            const interval = 1000 / state.fps;
            playTimer = setInterval(() => {
                if (currentFrame >= getTotalFrames() - 1) {
                    currentFrame = 0;
                }
                renderFrame(currentFrame + 1);
            }, interval);
        }
    });

    // --- Generate video ---
    btnGenerate.addEventListener("click", async () => {
        readState();
        btnGenerate.disabled = true;
        progressWrap.classList.remove("hidden");
        progressBar.style.width = "0%";
        progressText.textContent = "Generating...";

        const durationMs = Math.abs(state.endMs - state.startMs);
        const config = {
            width: state.width,
            height: state.height,
            fps: state.fps,
            mode: state.mode,
            startMs: state.startMs,
            endMs: state.endMs,
            intervalMs: state.intervalMs,
            format: state.format,
            fontFamily: state.fontFamily,
            fontSize: state.fontSize,
            fontColor: hexToRgba(state.fontColor, state.fontAlpha),
            fontBold: state.fontBold,
            fontItalic: state.fontItalic,
            textX: state.textX,
            textY: state.textY,
            textAlign: state.textAlign,
            strokeWidth: state.strokeWidth,
            strokeColor: state.strokeColor,
            durationMs: durationMs,
        };

        let fakeProgress = 0;
        const estimatedSeconds = (durationMs / 1000) * 2;
        const progressInterval = setInterval(() => {
            fakeProgress = Math.min(fakeProgress + (100 / (estimatedSeconds * 10)), 90);
            progressBar.style.width = fakeProgress + "%";
            progressText.textContent = `Generating... ${Math.round(fakeProgress)}%`;
        }, 100);

        try {
            const response = await fetch("/api/generate", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify(config),
            });

            clearInterval(progressInterval);

            if (!response.ok) {
                const err = await response.json();
                throw new Error(err.error || "Generation failed");
            }

            progressBar.style.width = "100%";
            progressText.textContent = "Downloading...";

            const blob = await response.blob();
            const url = URL.createObjectURL(blob);
            const a = document.createElement("a");
            a.href = url;
            a.download = "timer_video.mov";
            document.body.appendChild(a);
            a.click();
            document.body.removeChild(a);
            URL.revokeObjectURL(url);

            progressText.textContent = "Done!";
            setTimeout(() => {
                progressWrap.classList.add("hidden");
            }, 2000);
        } catch (err) {
            clearInterval(progressInterval);
            progressBar.style.width = "100%";
            progressBar.style.background = "var(--danger)";
            progressText.textContent = "Error: " + err.message;
            setTimeout(() => {
                progressWrap.classList.add("hidden");
                progressBar.style.background = "";
            }, 5000);
        } finally {
            btnGenerate.disabled = false;
        }
    });

    // --- Load fonts ---
    async function loadFonts() {
        try {
            const res = await fetch("/api/fonts");
            const fonts = await res.json();
            systemFonts = fonts;

            fontFamilySelect.innerHTML = "";

            fonts.forEach((f) => {
                const opt = document.createElement("option");
                opt.value = f.name;
                opt.textContent = f.name;
                fontFamilySelect.appendChild(opt);
            });

            if (fontFamilySelect.options.length > 0) {
                fontFamilySelect.options[0].selected = true;
                state.fontFamily = fontFamilySelect.options[0].value;
            }
        } catch (e) {
            console.warn("Failed to load fonts:", e);
        }
    }

    // --- Window resize ---
    window.addEventListener("resize", () => resizeCanvas());

    // --- Init ---
    async function init() {
        await loadFonts();
        readState();
        centerText();
        await loadBrowserFont(state.fontFamily);
        resizeCanvas();
    }

    init();
})();
