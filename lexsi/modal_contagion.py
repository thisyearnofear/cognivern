"""Modal app: serve base Aya Expanse 8B + the mandate LoRA for contagion runs.

Two model names from one process, one L40S:

    "base"  -> CohereLabs/aya-expanse-8b (unmodified)
    "tuned" -> base + Papajams/aya-expanse-8b-lexsi-v7 (LoRA)

That is what makes the mixed compositions affordable: seats in one episode are
routed by `swarm.contagion.build_generators` via LEXSI_BASE_MODEL /
LEXSI_TUNED_MODEL, and both names resolve to the same GPU.

Deploy:
    modal deploy lexsi/modal_contagion.py

Then on the box, with the printed URL:

    export LEXSI_MODEL_ENDPOINT=<url>/v1
    export LEXSI_BASE_MODEL=base
    export LEXSI_TUNED_MODEL=tuned
    python -m swarm.contagion --mode endpoint --out results/contagion/episodes.jsonl

Cost: L40S ~$1.95/hr. The full 36-episode matrix ran 12 episodes in ~2.5h on
Kaggle T4x2 in v8; expect roughly 2-2.5h per 12 episodes here. `modal app stop
lexsi-contagion-serve` when idle — scaledown_window alone still bills.

This app is separate from `modal_serve.py` on purpose: that one serves the
SFT-merged v3 model from the artifacts volume and is left untouched so v8
stays reproducible.
"""

import subprocess

import modal

app = modal.App("lexsi-contagion-serve")

BASE_MODEL = "CohereLabs/aya-expanse-8b"
BASE_NAME = "base"
LORA_ADAPTER = "Papajams/aya-expanse-8b-lexsi-v7"
LORA_NAME = "tuned"
PORT = 8000
MAX_MODEL_LEN = 16384

image = (
    modal.Image.debian_slim(python_version="3.12")
    .pip_install("vllm")
    .env(
        {
            "VLLM_ALLOW_LONG_MAX_MODEL_LEN": "1",
            "VLLM_USE_FLASHINFER_SAMPLER": "0",
            # Aya Expanse is gated (gated: auto); the token comes from the
            # existing Modal secret, so the download authenticates inside the
            # container without a local `hf auth login`.
            "HF_HUB_ENABLE_HF_TRANSFER": "1",
        }
    )
)

hf_secret = modal.Secret.from_name("hf-token")


@app.cls(
    image=image,
    gpu="L40S",
    secrets=[hf_secret],
    scaledown_window=20 * 60,
    timeout=60 * 60,
)
@modal.concurrent(max_inputs=16)
class VLLMServer:
    @modal.enter()
    def start(self) -> None:
        subprocess.Popen(
            [
                "vllm", "serve", BASE_MODEL,
                "--served-model-name", BASE_NAME,
                "--enable-lora",
                "--lora-modules", f"{LORA_NAME}={LORA_ADAPTER}",
                "--max-lora-rank", "16",
                "--host", "0.0.0.0",
                "--port", str(PORT),
                "--max-model-len", str(MAX_MODEL_LEN),
                "--gpu-memory-utilization", "0.92",
                "--enable-prefix-caching",
                "--enforce-eager",
            ]
        )

    @modal.web_server(PORT, startup_timeout=20 * 60)
    def web(self) -> None:
        """Port marker — vLLM (spawned in enter()) owns the listener."""
