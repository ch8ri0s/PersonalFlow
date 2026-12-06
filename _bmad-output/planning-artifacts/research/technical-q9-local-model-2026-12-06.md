---
title: 'Q9 — Ollama as the only local text-generation backend: platform floor, model shortlist, memory floor, detection'
date: 2026-12-06
type: technical-research
status: draft (web research, not validated on hardware)
scope: PersonalFLOW desktop (Electron, macOS + Windows). Ollama is not bundled or installed by the app.
---

# Q9: Local model via Ollama

**Question.** Ollama will be the only text-generation backend. It serves three uses: (1) plain-language questions over the contact graph, answered through tool calling or JSON output against SQLite (up to 10,000 contacts); (2) in-app chat over the graph; (3) extracting contacts and facts from pasted text into JSON. The target machines are 8–16 GB laptops, often with no discrete GPU.

**Labels used below.** **[confirmed]** means a primary source (Ollama docs, Ollama library page, model card) states it. **[derived]** means calculated here from primary-source numbers, with the formula shown. **[unconfirmed]** means secondary, estimated or missing.

---

## TL;DR

| Decision                                    | Answer                                                                                                                                                                                                    |
| ------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Default model (8 GB tier)                   | `qwen3.5:4b-q4_K_M`: 3.3 GB, Apache-2.0, BFCL-V4 50.3, 201 languages, KV cache about 0.5 GB at 16k                                                                                                        |
| Step-up (≥16 GB)                            | `qwen3.5:9b-q4_K_M`: 6.6 GB, Apache-2.0, BFCL-V4 66.1                                                                                                                                                     |
| Fallback family (Europe-made, strong FR/DE) | `ministral-3:3b` / `ministral-3:8b`, Apache-2.0 (no published BFCL)                                                                                                                                       |
| Low-RAM / long-context fallback             | `granite4:micro` (2.1 GB, BFCL v3 59.98) or `granite4:tiny-h` (4.2 GB, hybrid Mamba, near-zero KV growth)                                                                                                 |
| Memory floor                                | **8 GB** on Apple Silicon with 8k context. **16 GB recommended**, and the floor for Windows laptops without a GPU. Below 8 GB the app does not offer local AI.                                            |
| Ollama floor                                | macOS 14 Sonoma+, Windows 10 22H2+. Current stable is v0.40.21 (2026-12-04).                                                                                                                              |
| Must-dos in the client                      | Pin explicit quant tags. Send `options.num_ctx` on every request (the default is 4k on these machines). Send `think: false` on the tool and extraction paths. Call Ollama from the Electron main process. |

---

## A. Ollama platform requirements

| Item                                   | Value                                                                                                                                                                                                                                | Status / source                                                                        |
| -------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------- |
| macOS minimum                          | "macOS Sonoma (v14) or newer". On macOS 13 and older the app should show "system too old".                                                                                                                                           | [confirmed] docs.ollama.com/macos (fetched 2026-12-06)                                 |
| When the macOS floor rose to 14        | Not found in release notes or doc history                                                                                                                                                                                            | [unconfirmed]                                                                          |
| Apple Silicon                          | "Apple M series (CPU and GPU support)". GPU through Metal. Since 0.30.0, GGUF models run on llama.cpp Metal and safetensors on MLX, routed automatically.                                                                            | [confirmed] docs.ollama.com/macos; [secondary] InsiderLLM Weekly #12, 2026-06-08       |
| Intel Mac                              | "x86 (CPU only)". Supported but CPU-only, so the app should warn that it will be slow.                                                                                                                                               | [confirmed] docs.ollama.com/macos                                                      |
| macOS app bundle and CLI               | `/Applications/Ollama.app` (the user may decline "Move to Applications", so it can live elsewhere, e.g. `~/Applications`). CLI at `<install>/Ollama.app/Contents/Resources/ollama`. The app offers to link it into `/usr/local/bin`. | [confirmed] docs.ollama.com/macos                                                      |
| Windows minimum                        | "Windows 10 22H2 or newer, Home or Pro"                                                                                                                                                                                              | [confirmed] docs.ollama.com/windows                                                    |
| Windows GPU                            | NVIDIA driver 551.61+. AMD needs a ROCm v7 / HIP7 driver or a Vulkan-capable Radeon driver. Vulkan iGPU improvements landed in v0.40.17. Otherwise it runs on CPU.                                                                   | [confirmed] docs.ollama.com/windows; GitHub releases                                   |
| Windows install / CLI                  | Per-user install with no admin rights, under `%LOCALAPPDATA%\Programs\Ollama`. Added to the user PATH. `/DIR=` overrides the location.                                                                                               | [confirmed] docs.ollama.com/windows                                                    |
| Model store                            | macOS `~/.ollama/models`, Windows `C:\Users\%username%\.ollama\models`                                                                                                                                                               | [confirmed] docs.ollama.com/faq                                                        |
| Updates                                | macOS and Windows update themselves ("Restart to update" in the menubar or tray)                                                                                                                                                     | [confirmed] docs.ollama.com/faq                                                        |
| Current release line                   | **v0.40.21** (Latest, 2026-12-04). v0.40.22 is a pre-release (2026-12-05). The line moved through 0.40.18 → 0.40.21 between 2026-11-24 and 12-04, so the cadence is several releases a week.                                         | [confirmed] github.com/ollama/ollama/releases (fetched 2026-12-06)                     |
| Model-specific minimum Ollama versions | New families need a recent server. Ministral 3 "requires Ollama 0.13.1" at launch. The minimum for Qwen 3.5 was not found.                                                                                                           | [confirmed] for Ministral (ollama.com/library/ministral-3); [unconfirmed] for Qwen 3.5 |

---

## B. Model shortlist

Criteria: about 1–8B (9B accepted for the 16 GB tier), tool calling plus JSON, EN/FR/DE, a permissive licence, and available in the Ollama library.

### B.1 Shortlist table

| #   | Model / Ollama tag                                                             | Params                                                        | Download (q4_K_M)       | RAM at 8k / 16k ctx [derived]     | Tools in Ollama                                     | Licence                               | Released        | Function-calling / structured evidence                            |
| --- | ------------------------------------------------------------------------------ | ------------------------------------------------------------- | ----------------------- | --------------------------------- | --------------------------------------------------- | ------------------------------------- | --------------- | ----------------------------------------------------------------- |
| 1a  | **Qwen3.5 4B**: `qwen3.5:4b-q4_K_M` (bare `qwen3.5:4b` = 3.3–4.0 GB)           | 4B                                                            | 3.3 GB                  | ≈4.3 / ≈4.6 GB                    | yes (tools, thinking, vision badges)                | Apache-2.0                            | Feb 2026        | **BFCL-V4 50.3**, TAU2 79.9, IFEval 89.8, MMMLU 76.1 (model card) |
| 1b  | **Qwen3.5 9B**: `qwen3.5:9b-q4_K_M` (bare `qwen3.5:9b` = `latest`, 6.6–7.6 GB) | 9B                                                            | 6.6 GB                  | ≈7.6 / ≈7.8 GB                    | yes                                                 | Apache-2.0                            | Feb 2026        | **BFCL-V4 66.1**, TAU2 79.1, IFEval 91.5, MMMLU 81.2              |
| 2a  | **Ministral 3 3B**: `ministral-3:3b`                                           | 3B (+ vision encoder)                                         | 3.0 GB                  | ≈4.5 / ≈5.4 GB                    | yes ("native function calling and JSON outputting") | Apache-2.0                            | Dec 2025 (2512) | No BFCL published. Arena Hard 0.305, WildBench 56.8.              |
| 2b  | **Ministral 3 8B**: `ministral-3:8b` (= `latest`)                              | 8B (+ vision)                                                 | 6.0 GB                  | ≈7.8 / ≈8.9 GB                    | yes                                                 | Apache-2.0                            | Dec 2025        | No BFCL. Arena Hard 0.509, WildBench 66.8.                        |
| 3a  | **Granite 4.0 Micro**: `granite4:micro` (= `3b` = `latest`)                    | 3B dense                                                      | 2.1 GB                  | ≈3.4 / ≈4.1 GB                    | yes                                                 | Apache-2.0                            | 2025-10-02      | **BFCL v3 59.98**, IFEval avg 82.3, MMMLU 55.1                    |
| 3b  | **Granite 4.0 H-Tiny**: `granite4:tiny-h` (= `7b-a1b-h`)                       | 7B total / 1B active, hybrid Mamba-2                          | 4.2 GB                  | ≈5.0 / ≈5.0 GB                    | yes                                                 | Apache-2.0                            | 2025-10-02      | BFCL v3 57.65, IFEval avg 81.4, MMMLU 61.9                        |
| 4   | **Gemma 4 E4B / E2B**: `gemma4:e4b-it-q4_K_M`, `gemma4:e2b-it-q4_K_M`          | E4B 4.5B effective (8B with embeddings). E2B 2.3B eff. (5.1B) | E4B 6.6 GB. E2B 4.6 GB. | E4B ≈7.6–7.8 GB. E2B ≈5.5–5.7 GB. | yes ("native function-calling")                     | Apache-2.0 (first Gemma under Apache) | 2026-04-02      | No BFCL. Tau2 E4B 42.2%, E2B 24.5%. MMMLU 76.6 / 67.4.            |

**BFCL v3 and BFCL-V4 cannot be compared.** Granite reports v3. Qwen3.5 reports V4, which adds harder agentic and multi-turn categories, so its scores sit lower on the same model. Granite's 59.98 does **not** mean it calls tools better than Qwen3.5-4B's 50.3. No source puts all four families on one function-calling benchmark. **[unconfirmed]**

**Languages.** Qwen3.5: "201 languages and dialects". Ministral 3: EN, FR, ES, DE, IT, PT, NL, ZH, JA, KO, AR. Granite 4: EN, DE, ES, FR, JA, PT, AR, CS, IT, KO, NL, ZH. Gemma 4: no list on the Ollama page, MMMLU only. All four cover EN/FR/DE.

### B.2 How the RAM column was derived [derived]

RAM ≈ weights (q4_K_M download size) + KV cache at f16 + about 0.7 GB runtime overhead (compute buffers, graph). KV bytes per token = full-attention layers × KV heads × head_dim × 2 (K and V) × 2 bytes. Layer counts come from each model's `config.json` on Hugging Face (fetched 2026-12-06).

| Model              | Attention layers × KV heads × head_dim                                            | KV / token                            | KV @ 8k   | KV @ 16k                                 |
| ------------------ | --------------------------------------------------------------------------------- | ------------------------------------- | --------- | ---------------------------------------- |
| Qwen3.5-4B / 9B    | 8 full (of 32; the other 24 are Gated-DeltaNet linear) × 4 × 256                  | 32 KiB                                | 0.25 GiB  | 0.5 GiB                                  |
| Ministral-3-3B     | 26 × 8 × 128                                                                      | 104 KiB                               | 0.8 GiB   | 1.7 GiB                                  |
| Ministral-3-8B     | 34 × 8 × 128                                                                      | 136 KiB                               | 1.1 GiB   | 2.2 GiB                                  |
| Granite-4.0-Micro  | 40 × 8 × 64                                                                       | 80 KiB                                | 0.6 GiB   | 1.25 GiB                                 |
| Granite-4.0-H-Tiny | 4 attention (of 40; 36 Mamba) × 4 × 128                                           | 8 KiB                                 | 0.06 GiB  | 0.13 GiB                                 |
| Gemma-4-E4B        | 7 full (512-dim, 2 KV heads) + 35 sliding (512-token window), 18 KV-shared layers | ≤ 28 KiB (full layers) + fixed window | ≈0.25 GiB | ≈0.45 GiB (rough, KV-sharing reduces it) |

Notes:

- **Qwen3.5's hybrid attention is the main reason it wins on 8 GB.** Its KV cache is a third to a quarter of the dense 3B models' cache at the same context.
- `OLLAMA_KV_CACHE_TYPE=q8_0` halves the KV cache and `q4_0` quarters it. This only works with flash attention, and the setting is server-wide. The app cannot set it because the app does not own the Ollama server. **[confirmed]** docs.ollama.com/faq
- Download sizes for Ministral 3 and Gemma 4 include the vision projector (and audio for Gemma E-models). The app uses text only, but the projector still costs memory if Ollama loads it. **[unconfirmed]** whether it is loaded for text-only requests.
- The bare tags (`qwen3.5:4b`, `gemma4:e4b`) list a size _range_ and carry a different digest from the `-q4_K_M` tag. They probably resolve per platform, e.g. to MLX on Apple Silicon (4.0 GB). **Pin explicit `-q4_K_M` tags** so the size the app announces and the RAM it needs stay deterministic. **[unconfirmed]** resolution mechanism.

### B.3 Notes per model

- **Qwen3.5** has thinking **on** by default. Thinking adds a long hidden preamble to every turn, and on a laptop that is seconds per tool call. Send `think: false` on the NL-query and extraction paths and allow it for chat. Use `/api/show` to see the supported `think` values. **[confirmed]** docs.ollama.com/api/chat. Whether the published BFCL-V4 and TAU2 scores were run with thinking on is **[unconfirmed]**. Small-model function-calling accuracy without thinking may be lower.
- **Ministral 3** is Mistral's (EU) edge line, Apache-2.0, and has the strongest French pedigree. It is the main fallback if Qwen's provenance is a procurement concern for some customers. It has no function-calling benchmark and needs about 2× Qwen3.5's KV memory per token.
- **Granite 4** has the smallest footprint and an auditable, enterprise-oriented licence posture (IBM). `tiny-h` keeps memory flat as context grows and runs only 1B active parameters per token, so it should be fast on CPU-only Windows. **[unconfirmed]** no measured tok/s. Its multilingual scores are the weakest of the four (MMMLU 55–62).
- **Gemma 4 E4B** is a strong general model, but at 6.6 GB it is **not an 8 GB option**. On a 16 GB machine it is an alternative to Qwen3.5-9B, but its agentic score (Tau2 42.2%) trails Qwen3.5-4B (TAU2 79.9). E2B (4.6 GB) is borderline on 8 GB.
- **Excluded:** Llama 3.2 3B (Llama Community Licence, not permissive in the sense needed), Phi-4-mini (MIT, but superseded and weaker in multilingual use; not re-researched). The `qwen4` library page currently lists only a 35B-A3B (36 GB) tag, so it does not fit these machines. Smaller Qwen4 sizes are **[unconfirmed]** / not yet in the library.

---

## C. Memory floor

### C.1 Evidence on speed

| Machine                              | Model (proxy)               | tok/s                                                                   | Kind                                                            | Source                          |
| ------------------------------------ | --------------------------- | ----------------------------------------------------------------------- | --------------------------------------------------------------- | ------------------------------- |
| M1 MacBook Air 8 GB, Ollama defaults | Qwen3 4B Q4 (~3.2 GB)       | 20–35                                                                   | measured (method not described)                                 | InsiderLLM, 2026-02-26          |
| same                                 | Gemma 3 4B Q4               | 20–35                                                                   | measured                                                        | same                            |
| same                                 | Phi-4-mini 3.8B Q4          | 25–40                                                                   | measured                                                        | same                            |
| same                                 | Mistral 7B Q4_K_M (~5.1 GB) | 10–14, **falling to 3–5 once context passes about 2–4k and swap grows** | measured                                                        | same                            |
| same                                 | Qwen2.5 7B Q4_K_M           | 8–12                                                                    | measured                                                        | same                            |
| M1 8 GB                              | Qwen3.5 4B Q4_K_M           | ~14.7                                                                   | **estimate** (bandwidth ÷ size)                                 | llmrun.dev (fetched 2026-12-06) |
| M1 8 GB                              | Gemma 4 E4B Q4_K_M          | ~42                                                                     | **estimate, not credible** (6.6 GB will not fit the GPU budget) | llmcheck.net                    |
| 16 GB laptop (M-series or Windows)   | any shortlisted model       | —                                                                       | **no source found**                                             | —                               |
| Windows, CPU-only, 8–16 GB           | any shortlisted model       | —                                                                       | **no source found**                                             | —                               |

The figures are proxies. No source measured the shortlisted 2026 models on the target hardware. On paper, Qwen3.5-4B should land near Qwen3-4B (same weight size, smaller KV). Decode speed is bound by memory bandwidth. **[derived]** M1 ≈ 68 GB/s ÷ 3.3 GB puts the ceiling around 20 tok/s, so 15–25 tok/s is a reasonable expectation. A dual-channel DDR4/DDR5 Windows laptop (≈40–90 GB/s, CPU decode) would give roughly 8–20 tok/s for 3.3 GB weights. Prompt processing (prefill) on CPU is much slower than on Metal, and that dominates tool calls that carry a large schema and long graph results. **[unconfirmed]**

### C.2 Memory budget on an 8 GB Mac

- macOS takes about 2–3 GB. The Metal GPU working set is capped at about 75% of unified memory, about 6 GB on an 8 GB machine. **[secondary/estimate]** InsiderLLM 2026-02-26.
- PersonalFLOW (Electron with renderer and main) also needs about 0.5–1 GB **[unconfirmed for this app; measure]**.
- `qwen3.5:4b-q4_K_M` at 8k context needs about 4.3 GB, which fits under the ~6 GB cap with roughly 1.5 GB of slack. At 16k (about 4.6 GB) it still fits, but with a browser open it is close to swapping. 7–9B models (6.6+ GB) do **not** fit 8 GB, and the data shows what happens then: 3–5 tok/s once swap starts.

### C.3 Recommendation

| RAM                                      | Behaviour                                                                                                                                                                                                                    |
| ---------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **< 8 GB**                               | Don't offer local AI. Explain: "Local AI needs at least 8 GB of memory. This computer has N GB. PersonalFLOW works fully without it; plain-language questions and text extraction stay off." No model download is suggested. |
| **8 GB** (Apple Silicon)                 | Offer `qwen3.5:4b-q4_K_M` with `num_ctx` 8192. Warn: "Works best with other apps closed. Answers may take a few seconds." Granite `micro` is the fallback if memory pressure is detected.                                    |
| **8 GB** (Windows / Intel Mac, CPU-only) | Allowed but marked "slow on this computer". Same model, 8k context. **[unconfirmed]** usable speed, so measure before promising anything.                                                                                    |
| **≥ 16 GB**                              | Default stays `qwen3.5:4b-q4_K_M` at 16k (faster, more headroom). Offer `qwen3.5:9b-q4_K_M` as "better answers, slower".                                                                                                     |

**Floor in one line:** 8 GB unified memory on Apple Silicon running `qwen3.5:4b-q4_K_M` at 8k context. 16 GB recommended, and treated as the practical floor on CPU-only Windows.

**Tradeoff for the 16 GB step-up.** `qwen3.5:9b` is just outside the 1–8B band and has the best evidence (BFCL-V4 66.1). `ministral-3:8b` is inside the band and EU-made, but needs about 1.3 GB more for KV at 16k and publishes no function-calling score. Prefer Qwen3.5-9B unless provenance overrides.

**Context trap.** Ollama's default context is set by VRAM: "< 24 GiB VRAM: 4k context". Every target machine falls under that, so **the app must send `options.num_ctx` on every `/api/chat` call**. Without it, chat history, tool schemas and pasted text are cut off at 4k with no error. **[confirmed]** docs.ollama.com/context-length; docs.ollama.com/api/chat (`num_ctx`: "Context length size (number of tokens)").

**Graph scale.** 10,000 contacts never fit in context at these sizes. The design must stay "model emits a tool call or JSON query → app runs SQL → app returns a small result set". Cap tool results (e.g. top-N rows plus a count) so the result plus the schema stays well under `num_ctx`.

---

## D. Detection and model management

### D.1 State machine

| State                         | How to detect                                                                                                                                                                                                                                                                                                                                                                                                                | Source                                                                                          |
| ----------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------- |
| **Running**                   | `GET http://127.0.0.1:11434/api/version` returns 200 `{"version":"0.x.y"}`. Honour a user-set `OLLAMA_HOST` (default bind 127.0.0.1:11434).                                                                                                                                                                                                                                                                                  | [confirmed] github.com/ollama/ollama docs/api.md; docs.ollama.com/faq                           |
| **Installed but not running** | Connection refused on 11434 **and** the install is on disk. macOS: `/Applications/Ollama.app` or `~/Applications/Ollama.app` (or search by bundle id), or `ollama` on PATH, or `/usr/local/bin/ollama`. Windows: `%LOCALAPPDATA%\Programs\Ollama\ollama.exe`, or `ollama` on PATH (the `/DIR=` install can be elsewhere, so PATH is the fallback). An HTTP refusal alone cannot separate "not running" from "not installed". | [confirmed] paths from docs.ollama.com/macos and /windows; bundle id **[unconfirmed]**          |
| **Not installed**             | Refused, and none of the above paths exist.                                                                                                                                                                                                                                                                                                                                                                                  | —                                                                                               |
| **Too old**                   | `/api/version` is below the app's minimum, which should be the minimum required by the pinned model family. Ollama returns an error on pull or load for unsupported architectures. Tell the user to update ("Restart to update" in the Ollama menu).                                                                                                                                                                         | [confirmed] versioning; per-model minimum for Qwen3.5 **[unconfirmed]**                         |
| **Model present**             | `GET /api/tags`, then match the pinned tag against `models[].name` (also gives `size`, `digest`, `details.parameter_size`, `details.quantization_level`).                                                                                                                                                                                                                                                                    | [confirmed] docs.ollama.com/api/tags                                                            |
| **Model capable**             | `POST /api/show {"model": …}` returns `capabilities: [...]` ("List of supported features"; the doc example shows `completion, thinking, vision`). Check for `tools`.                                                                                                                                                                                                                                                         | [confirmed] field; the `tools` value isn't in the doc example **[unconfirmed]** but is expected |
| **Loaded / on GPU**           | `GET /api/ps` lists loaded models with `size_vram`. `size_vram < size` means it spilled to CPU, so warn about speed.                                                                                                                                                                                                                                                                                                         | [confirmed] docs/api.md; FAQ (`ollama ps` Processor column)                                     |

The app may start Ollama when it is installed but stopped. On macOS that means opening the app bundle. On Windows it means launching `ollama app.exe` or `ollama serve`. Whether to do this is a product decision ("we don't install it" does not rule out "we start it"). **[unconfirmed]** exact Windows tray executable name.

### D.2 Pull with progress

- `POST /api/pull {"model":"qwen3.5:4b-q4_K_M"}` streams by default as `application/x-ndjson`. Each line has `status`, optional `digest`, `total` and `completed`. The sequence is `pulling manifest` → per-layer `pulling <digest>` lines with byte counts → `verifying sha256 digest` → `writing manifest` → (`removing any unused layers`) → `success`. **[confirmed]** docs.ollama.com/api/pull; docs/api.md
- **Progress bar:** a model has several layers (weights, template, params, licence, projector), so keep `{digest → total, completed}` and display Σcompleted / Σtotal. A plain per-line percentage resets with each layer.
- Cancelling: abort the HTTP request. **[unconfirmed]** whether partial blobs resume on the next pull (behaviour seen historically, not re-verified in 2026 docs).

### D.3 Calling conventions for the three uses

| Use                     | Endpoint and options                                                                                                                                                                                                                                                                                                                                                                                                |
| ----------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| NL query over the graph | `/api/chat` with `tools: [...]`, `think: false`, `options: {num_ctx: 8192, temperature: 0}`. Loop until a response has no `tool_calls`; models can emit parallel calls (each has an `index`). **[confirmed]** docs.ollama.com/capabilities/tool-calling                                                                                                                                                             |
| Chat                    | `/api/chat`, `stream: true`. Gather `thinking`, `content` and `tool_calls` across chunks.                                                                                                                                                                                                                                                                                                                           |
| Extraction to JSON      | `/api/chat` with `format: <JSON Schema>` (generated from the Zod schema with `z.toJSONSchema()`), `temperature: 0`. Also put the schema in the prompt, and validate with the same Zod schema. **[confirmed]** docs.ollama.com/capabilities/structured-outputs. Whether `format` combines with `tools` or `think` in one call is **not documented [unconfirmed]**, so keep extraction a separate call without tools. |

**Electron:** make every Ollama call from the **main process**. A renderer `fetch` from a custom-scheme or `file://` origin runs into Ollama's origin allow-list (`OLLAMA_ORIGINS`) **[unconfirmed]** for the packaged-app origin. The main process also lets one service own health polling, pulls and `keep_alive`.

---

## Unconfirmed items (ranked by decision impact)

1. **Real tok/s for the shortlisted 2026 models** (Qwen3.5-4B/9B, Ministral 3, Granite 4) on M1/M2 8 GB, on 16 GB machines, and above all on **CPU-only Windows laptops**. None was found, and the only measured numbers are older proxies (Qwen3 4B: 20–35 tok/s on an M1 8 GB). Prefill latency for tool schemas on CPU is unknown, and it could put the Windows floor at 16 GB.
2. **Comparable function-calling accuracy without thinking.** BFCL-V4 (Qwen) and BFCL v3 (Granite) can't be compared. Ministral 3 and Gemma 4 publish none. Whether Qwen3.5-4B keeps its scores with `think: false` is unknown. An in-house eval on PersonalFLOW's own tool set (EN/FR/DE prompts) should decide the pick.
3. **Per-platform tag resolution and minimum Ollama version.** Bare tags (`qwen3.5:4b`) show size ranges and differ in digest from `-q4_K_M`, probably resolving to MLX on Apple Silicon. The minimum Ollama version that runs Qwen3.5 is not stated. Neither is the release in which macOS 14 became the floor.

Lesser: whether vision projectors load for text-only requests; whether `format` and `tools` can be combined in one call; the Windows tray executable name and macOS bundle id; whether interrupted pulls resume.

---

## Sources (fetched 2026-12-06 unless noted)

Ollama (primary)

- macOS requirements, paths: https://docs.ollama.com/macos
- Windows requirements, paths: https://docs.ollama.com/windows
- FAQ (bind address, model store, keep-alive, flash attention / KV cache type, updates): https://docs.ollama.com/faq
- Context length defaults by VRAM: https://docs.ollama.com/context-length
- `/api/chat` fields (`tools`, `format`, `options.num_ctx`, `think`): https://docs.ollama.com/api/chat
- `/api/pull` streaming: https://docs.ollama.com/api/pull
- `/api/tags`: https://docs.ollama.com/api/tags
- `/api/show` capabilities: https://docs.ollama.com/api-reference/show-model-details
- `/api/version`, `/api/ps`, pull status sequence: https://github.com/ollama/ollama/blob/main/docs/api.md
- Tool calling: https://docs.ollama.com/capabilities/tool-calling
- Structured outputs: https://docs.ollama.com/capabilities/structured-outputs
- Releases (v0.40.21 latest 2026-12-04, v0.40.22 pre-release 2026-12-05): https://github.com/ollama/ollama/releases
- Library: https://ollama.com/library/qwen3.5 · https://ollama.com/library/qwen3.5/tags · https://ollama.com/library/ministral-3 · https://ollama.com/library/granite4 · https://ollama.com/library/granite4/tags · https://ollama.com/library/gemma4 · https://ollama.com/library/gemma4/tags · https://ollama.com/library/qwen4 · https://ollama.com/search?c=tools

Model cards and configs (primary)

- Qwen3.5-4B (Apache-2.0, Feb 2026, BFCL-V4 / TAU2 / IFEval / MMMLU for 4B and 9B): https://huggingface.co/Qwen/Qwen3.5-4B (configs: …/Qwen3.5-4B and …/Qwen3.5-9B `config.json`)
- Ministral 3 3B Instruct 2512 (Apache-2.0, languages, Arena Hard / WildBench): https://huggingface.co/mistralai/Ministral-3-3B-Instruct-2512 (paper arXiv 2601.08584, Jan 2026)
- Granite 4.0 Micro (Apache-2.0, 2025-10-02, BFCL v3 / IFEval / MMMLU for Micro, H-Micro, H-Tiny): https://huggingface.co/ibm-granite/granite-4.0-micro
- Gemma 4 E4B config: https://huggingface.co/google/gemma-4-E4B-it · launch / Apache-2.0: https://blog.google/innovation-and-ai/technology/developers-tools/gemma-4/ · https://the-decoder.com/googles-gemma-4-is-now-available-with-apache-2-0-licensing-for-the-first-time/ (launch 2026-04-02 per https://rits.shanghai.nyu.edu/ai/google-releases-gemma-4-frontier-open-models-under-apache-2-0/)

Secondary / estimates (treat with care)

- InsiderLLM, "What Can You Run on 8GB Apple Silicon?" (2026-02-26, measured ranges on a base M1 Air): https://insiderllm.com/guides/8gb-apple-silicon-local-ai/
- InsiderLLM Weekly #12, "Ollama quietly changed how your Mac runs models" (2026-06-08, 0.30.0 MLX + Metal routing): https://buttondown.com/insiderllm/archive/ollama-quietly-changed-how-your-mac-runs-models/
- llmrun.dev M1 8 GB estimates: https://llmrun.dev/device/macbook-air-13-m1-8gb
- llmcheck.net M1 estimates (not credible for Gemma 4 E4B): https://llmcheck.net/models/gemma-4-e4b-on-m1/
