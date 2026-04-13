import init, { start_pedal_worklet } from "./pkg/web_paddle_client.js";

class PedalProcessor extends AudioWorkletProcessor {
  constructor() {
    super();
    this.pedal = null;
    this.frameCount = 0; // Throttling counter
    this.currentVolume = 0.7; // Default volume
    this.port.onmessage = async (event) => {
      if (event.data.type === "init") {
        try {
          await init(event.data.wasmModule);

          this.pedal = start_pedal_worklet(event.data.sampleRate);

          console.log("🎸 AudioWorklet: Rust DSP Engine Engaged");
        } catch (err) {
          console.error("AudioWorklet: Wasm Initialization Failed", err);
        }
      }
      if (event.data.type === "SET_VOLUME") {
        this.currentVolume = event.data.value;
      }
      if (event.data.type === "LOAD_IR") {
        if (this.pedal) {
          this.pedal.load_ir(event.data.ir);
          console.log(" IR Loaded in DSP");
        }
      }
    };
  }

  process(inputs, outputs, parameters) {
    const input = inputs[0];
    const output = outputs[0];

    if (this.pedal && input.length > 0 && input[0]) {
      const inputChannel = input[0];

      const leftOutput = output[0];
      const rightOutput = output[1] || output[0];

      this.pedal.process_samples(
        inputChannel,
        leftOutput,
        rightOutput,
        this.currentVolume,
      );
      this.frameCount++;

      if (this.frameCount % 8 === 0) {
        this.port.postMessage({
          type: "waveform",
          samples: leftOutput,
        });
        this.frameCount = 0;
      }
    }

    return true;
  }
}

registerProcessor("pedal-processor", PedalProcessor);
