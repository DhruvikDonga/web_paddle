import init from "/public/pkg/web_paddle_client.js";
import eqUrl from "./assets/eq.wav";
async function run() {
  await init();

  const inputSelect = document.querySelector("#input-select");
  const outputSelect = document.querySelector("#output-select");
  const btn = document.querySelector("#power-btn");
  const statusLabel = document.querySelector("#status");

  const volumeSlider = document.getElementById("volume-slider");
  const volumeValue = document.getElementById("volume-value");

  let activeStream = null;
  let audioCtx = null;
  let pedalNode = null;
  let isLive = false;

  volumeSlider.addEventListener("input", (e) => {
    const val = parseFloat(e.target.value);
    volumeValue.innerText = `${Math.round(val * 100)}%`;

    if (pedalNode) {
      pedalNode.port.postMessage({
        type: "SET_VOLUME",
        value: val,
      });
    }
  });

  async function refreshDevices() {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const devices = await navigator.mediaDevices.enumerateDevices();
      stream.getTracks().forEach((t) => t.stop());

      const btRegex =
        /bluetooth|airpods|buds|wireless|qc35|wh-1000|hands-free/i;

      const createOption = (d, fallback) => {
        const rawLabel = (d.label || fallback).toLowerCase();
        const isBluetooth = btRegex.test(rawLabel);
        const suffix = isBluetooth ? " 🚩 (HIGH LATENCY)" : "";

        return `<option value="${d.deviceId}" data-latency="${
          isBluetooth ? "high" : "low"
        }">
            ${d.label || fallback}${suffix}
          </option>`;
      };

      inputSelect.innerHTML = devices
        .filter((d) => d.kind === "audioinput")
        .map((d) => createOption(d, "Microphone"))
        .join("");

      outputSelect.innerHTML = devices
        .filter((d) => d.kind === "audiooutput")
        .map((d) => createOption(d, "Speaker"))
        .join("");

      checkSelectedLatency();
    } catch (e) {
      statusLabel.innerText = "STATUS: PERMISSION ERROR";
    }
  }

  function checkSelectedLatency() {
    const selectedOption = outputSelect.options[outputSelect.selectedIndex];

    if (selectedOption?.dataset.latency === "high") {
      statusLabel.innerHTML =
        "STATUS: <span style='color:#ff4444;'>LATENCY WARNING</span>";
      console.warn("⚠️ Bluetooth detected (~150ms+ delay)");
    }
  }

  outputSelect.onchange = checkSelectedLatency;

  await refreshDevices();

  btn.onclick = async () => {
    if (!isLive) {
      try {
        statusLabel.innerText = "STATUS: BOOTING DSP...";

        audioCtx = new AudioContext({
          latencyHint: "interactive",
        });

        await audioCtx.resume();

        await audioCtx.audioWorklet.addModule("processor.js");

        const wasmUrl = new URL(
          "/public/pkg/web_paddle_client_bg.wasm",
          import.meta.url,
        );
        const response = await fetch(wasmUrl);
        const wasmBytes = await response.arrayBuffer();

        pedalNode = new AudioWorkletNode(audioCtx, "pedal-processor");

        pedalNode.port.postMessage({
          type: "SET_VOLUME",
          value: parseFloat(volumeSlider.value),
        });

        const irResponse = await fetch(eqUrl);
        const irArrayBuffer = await irResponse.arrayBuffer();

        const audioBuffer = await audioCtx.decodeAudioData(irArrayBuffer);

        const irData = audioBuffer.getChannelData(0);

        pedalNode.port.postMessage({
          type: "LOAD_IR",
          ir: irData,
        });

        pedalNode.port.postMessage({
          type: "init",
          wasmModule: wasmBytes,
          sampleRate: audioCtx.sampleRate,
        });

        activeStream = await navigator.mediaDevices.getUserMedia({
          audio: {
            deviceId: inputSelect.value
              ? { exact: inputSelect.value }
              : undefined,
            echoCancellation: false,
            noiseSuppression: false,
            autoGainControl: false,
          },
        });

        const source = audioCtx.createMediaStreamSource(activeStream);

        source.connect(pedalNode);
        pedalNode.connect(audioCtx.destination);

        if (outputSelect.value && audioCtx.setSinkId) {
          try {
            await audioCtx.setSinkId(outputSelect.value);
          } catch (e) {
            console.warn("Output device switch not supported");
          }
        }

        const canvas = document.querySelector("#waveform");
        const ctx = canvas?.getContext("2d");

        pedalNode.port.onmessage = (event) => {
          if (event.data.type === "waveform" && ctx) {
            drawWaveform(event.data.samples);
          }
        };

        function drawWaveform(samples) {
          ctx.clearRect(0, 0, canvas.width, canvas.height);

          ctx.lineWidth = 2;
          ctx.strokeStyle = "#00ffcc";
          ctx.beginPath();

          const sliceWidth = canvas.width / samples.length;
          let x = 0;

          for (let i = 0; i < samples.length; i++) {
            const v = (samples[i] + 1) / 2;
            const y = canvas.height - v * canvas.height;

            if (i === 0) ctx.moveTo(x, y);
            else ctx.lineTo(x, y);

            x += sliceWidth;
          }

          ctx.stroke();
        }

        isLive = true;
        btn.innerText = "Power Off";
        btn.classList.add("active");
        statusLabel.innerHTML =
          "STATUS: <span class='live-text'>LIVE 🎸</span>";

        console.log("🎸 DSP ENGINE LIVE");
      } catch (err) {
        console.error(err);
        statusLabel.innerText = "STATUS: ERROR";
      }
    } else {
      if (activeStream) {
        activeStream.getTracks().forEach((t) => t.stop());
      }

      if (audioCtx) {
        await audioCtx.close();
      }

      pedalNode = null;
      audioCtx = null;
      activeStream = null;

      isLive = false;

      btn.innerText = "Power On";
      btn.classList.remove("active");
      statusLabel.innerText = "STATUS: STANDBY";

      console.log("🛑 DSP STOPPED");
    }
  };
}

run();
