# Local classifier runtime

These browser-only runtime files are vendored so SignalShelf never executes classifier code from a third-party CDN.

- Source: `@huggingface/transformers` 3.8.1, Apache-2.0 (license in `TRANSFORMERS_LICENSE`)
- Runtime: ONNX Runtime Web files distributed with that package
- Model weights and tokenizer files are intentionally not included. They are public, read-only downloads from the selected Hugging Face model repository and do not contain saved SignalShelf content.

SHA-256 checksums:

```text
803c3ff28ab25dac9ac90ca441625a42ec9cb40da65b0962f264f8d4c075b796  transformers.js
08fb86ec433c78bfb032c5d84a68b8e8e5a8d81268fa39e24314179a5767a5b9  ort-wasm-simd-threaded.jsep.mjs
c46655e8a94afc45338d4cb2b840475f88e5012d524509916e505079c00bfa39  ort-wasm-simd-threaded.jsep.wasm
43c25054b6b9ac000f786c65545ff83a45f871e0e310e8c2f4d48a363bb66db4  ort-wasm-simd-threaded.mjs
f061472c6e77d6d50d079aacdc0ff9b63fee287ddd2cbf46cf62438d3891de2b  ort-wasm-simd-threaded.wasm
```
