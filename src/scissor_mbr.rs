use fundsp::prelude::*;

const MAX_IR_LEN: usize = 1024;

pub struct IRConvolver {
    ir: Vec<f32>,
    buffer: Vec<f32>,
    pos: usize,
}

impl IRConvolver {
    pub fn new(ir: Vec<f32>) -> Self {
        let len = ir.len();
        Self {
            ir,
            buffer: vec![0.0; len],
            pos: 0,
        }
    }

    #[inline]
    pub fn process(&mut self, input: f32) -> f32 {
        let len = self.ir.len();

        self.buffer[self.pos] = input;

        let mut output = 0.0;
        let mut buf_index = self.pos;

        for i in 0..len {
            output += self.ir[i] * self.buffer[buf_index];

            if buf_index == 0 {
                buf_index = len - 1;
            } else {
                buf_index -= 1;
            }
        }

        self.pos += 1;
        if self.pos >= len {
            self.pos = 0;
        }

        output
    }
}

pub struct GuitarProcessorDSP {
    pub graph: Box<dyn AudioUnit>,
    pub ir: IRConvolver,
    gate_gain: f32,
    envelope: f32,
}

impl GuitarProcessorDSP {
    pub fn new(sample_rate: f64) -> Self {
        let input_stage = mul(1.5) >> highpass_hz(80.0, 1.0);

        let bands = split::<U3>()
            >> ((lowpass_hz(250.0, 1.0) * 1.1)
                + (bandpass_hz(1200.0, 0.8) >> lowpass_hz(4000.0, 0.7) >> shape(Tanh(1.2)) * 0.8)
                + (highpass_hz(3500.0, 1.0) * 0.15));

        let chain = input_stage >> mul(0.6) >> bands >> dcblock::<f32>() >> limiter(0.01, 0.05);

        let mut boxed_chain = Box::new(chain);
        boxed_chain.set_sample_rate(sample_rate);
        boxed_chain.reset();

        Self {
            graph: boxed_chain,
            ir: IRConvolver::new(default_ir()),
            gate_gain: 0.0,
            envelope: 0.0,
        }
    }

    pub fn load_ir(&mut self, mut ir_data: Vec<f32>) {
        if ir_data.len() > MAX_IR_LEN {
            ir_data.truncate(MAX_IR_LEN);
        }

        let max = ir_data.iter().cloned().fold(0.0_f32, f32::max);

        if max > 0.0 {
            for x in ir_data.iter_mut() {
                *x /= max;
            }
        }

        self.ir = IRConvolver::new(ir_data);
    }

    fn update_envelope(&mut self, input_abs: f32) -> f32 {
        if input_abs > self.envelope {
            self.envelope = input_abs;
        } else {
            self.envelope *= 0.995;
        }

        let target = if self.envelope > 0.02 {
            1.0
        } else if self.envelope < 0.008 {
            0.0
        } else {
            self.gate_gain
        };

        self.gate_gain += (target - self.gate_gain) * 0.08;

        self.gate_gain
    }

    pub fn process_frame(&mut self, left: f32, right: f32, ui_volume: f32) -> f32 {
        let raw_input = (left + right) * 0.5;

        let gate = self.update_envelope(raw_input.abs());

        let mut output = [0.0; 1];

        self.graph.tick(&[raw_input * gate], &mut output);

        let amp_signal = output[0];

        // Apply IR cabinet
        let cabbed = self.ir.process(amp_signal);

        cabbed * ui_volume
    }
}

fn default_ir() -> Vec<f32> {
    vec![0.8, 0.6, 0.4, 0.2, 0.1, 0.05, 0.02, 0.01, 0.005, 0.002]
}
