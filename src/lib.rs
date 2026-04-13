mod scissor_mbr;

use scissor_mbr::GuitarProcessorDSP;
use wasm_bindgen::prelude::*;

#[wasm_bindgen]
pub struct PedalHandleAW {
    processor: GuitarProcessorDSP,
}

#[wasm_bindgen]
impl PedalHandleAW {
    #[wasm_bindgen(constructor)]
    pub fn new(sample_rate: f64) -> PedalHandleAW {
        PedalHandleAW {
            processor: GuitarProcessorDSP::new(sample_rate),
        }
    }

    #[wasm_bindgen]
    pub fn load_ir(&mut self, ir_data: Vec<f32>) {
        self.processor.load_ir(ir_data);
    }

    pub fn process_samples(
        &mut self,
        input: &[f32],
        output_left: &mut [f32],
        output_right: &mut [f32],
        ui_volume: f32,
    ) {
        let len = input.len().min(output_left.len()).min(output_right.len());

        for i in 0..len {
            let sample = input[i];

            let processed = self.processor.process_frame(sample, sample, ui_volume);

            output_left[i] = processed;
            output_right[i] = processed;
        }
    }
}

#[wasm_bindgen]
pub fn start_pedal_worklet(sample_rate: f64) -> PedalHandleAW {
    PedalHandleAW::new(sample_rate)
}
