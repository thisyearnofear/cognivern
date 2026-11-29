"""Detached Modal control-plane wrapper for one Tinker Lexsi job.

The laptop is only responsible for building/launching this remote job. Once started
with `modal run --detach`, the Python process that sequences Tinker operations runs
in Modal and is independent of the local CLI session.
"""

import os
from pathlib import Path

import modal

APP_NAME = os.environ.get("LEXSI_TINKER_APP", "lexsi-tinker-calibration-amount-arithmetic")
TRAIN_DATA_PATH = os.environ.get(
    "LEXSI_TINKER_TRAIN",
    "colab/training_confirmatory_v1/strict/amount_arithmetic/calibration_seed20261130/sft_strict_holdout_amount_arithmetic.jsonl",
)
EVAL_DATA_PATH = os.environ.get(
    "LEXSI_TINKER_EVAL",
    "colab/staging_v4_powered/pilot_eval_demo50/eval_pilot_holdout_amount_arithmetic.jsonl",
)
PROMPT_PATH = os.environ.get("LEXSI_TINKER_PROMPT", "colab/staging/prompt_template.txt")
OUT = os.environ.get("LEXSI_TINKER_OUT", "/artifacts/tinker-calibration-amount-arithmetic-seed20261130")
HELDOUT_FAMILY = os.environ.get("LEXSI_TINKER_HELDOUT_FAMILY", "amount_arithmetic")
SEED = int(os.environ.get("LEXSI_TINKER_SEED", "20261130"))
EPOCHS = int(os.environ.get("LEXSI_TINKER_EPOCHS", "1"))
EVAL_CONCURRENCY = int(os.environ.get("LEXSI_TINKER_EVAL_CONCURRENCY", "16"))
STATE_CHECKPOINT_EVERY = int(os.environ.get("LEXSI_TINKER_STATE_CHECKPOINT_EVERY", "50"))
CHECKPOINT_TTL_SECONDS = int(os.environ.get("LEXSI_TINKER_CHECKPOINT_TTL_SECONDS", str(7 * 24 * 3600)))
BASE_EVAL_CACHE_DIR = os.environ.get("LEXSI_TINKER_BASE_EVAL_CACHE_DIR", "")
TIMEOUT_SECONDS = int(os.environ.get("LEXSI_TINKER_MODAL_TIMEOUT_SECONDS", str(8 * 60 * 60)))
VALIDATE_ONLY = os.environ.get("LEXSI_TINKER_VALIDATE_ONLY", "").lower() in {"1", "true", "yes"}

FUNCTION_ENV = {
    "LEXSI_TINKER_APP": APP_NAME,
    "LEXSI_TINKER_TRAIN": TRAIN_DATA_PATH,
    "LEXSI_TINKER_EVAL": EVAL_DATA_PATH,
    "LEXSI_TINKER_PROMPT": PROMPT_PATH,
    "LEXSI_TINKER_OUT": OUT,
    "LEXSI_TINKER_HELDOUT_FAMILY": HELDOUT_FAMILY,
    "LEXSI_TINKER_SEED": str(SEED),
    "LEXSI_TINKER_EPOCHS": str(EPOCHS),
    "LEXSI_TINKER_EVAL_CONCURRENCY": str(EVAL_CONCURRENCY),
    "LEXSI_TINKER_STATE_CHECKPOINT_EVERY": str(STATE_CHECKPOINT_EVERY),
    "LEXSI_TINKER_CHECKPOINT_TTL_SECONDS": str(CHECKPOINT_TTL_SECONDS),
    "LEXSI_TINKER_BASE_EVAL_CACHE_DIR": BASE_EVAL_CACHE_DIR,
    "LEXSI_TINKER_MODAL_TIMEOUT_SECONDS": str(TIMEOUT_SECONDS),
    "LEXSI_TINKER_VALIDATE_ONLY": "1" if VALIDATE_ONLY else "",
}

app = modal.App(APP_NAME)
ART = "/artifacts"
volume = modal.Volume.from_name("lexsi-heldout-artifacts", create_if_missing=True)
tinker_secret = modal.Secret.from_name("tinker-api-key")

image = (
    modal.Image.debian_slim(python_version="3.12")
    .pip_install(
        "torch==2.15.0+cpu",
        extra_index_url="https://download.pytorch.org/whl/cpu",
    )
    .pip_install(
        "tinker==0.40.1",
        "tinker-cookbook==0.7.1",
        "pydantic==2.14.4",
        "pydantic-core==2.50.5",
        "numpy==2.5.5",
        "transformers==5.24.1",
        "tokenizers==0.23.3",
    )
    .add_local_file("tinker_heldout.py", "/opt/lexsi/tinker_heldout.py", copy=True)
    .add_local_file(TRAIN_DATA_PATH, "/data/train.jsonl", copy=True)
    .add_local_file(EVAL_DATA_PATH, "/data/eval.jsonl", copy=True)
    .add_local_file(PROMPT_PATH, "/data/prompt_template.txt", copy=True)
)


@app.function(
    image=image,
    cpu=1.0,
    memory=4096,
    secrets=[tinker_secret],
    volumes={ART: volume},
    timeout=TIMEOUT_SECONDS,
    env=FUNCTION_ENV,
)
def run_job() -> str:
    import json
    import subprocess
    import threading
    import time
    from datetime import datetime, timezone

    out_dir = Path(OUT)
    out_dir.mkdir(parents=True, exist_ok=True)
    status_path = out_dir / "modal_controller_status.json"

    def write_status(status, **extra):
        payload = {
            "status": status,
            "updated_at": datetime.now(timezone.utc).isoformat(),
            "modal_app": APP_NAME,
            "heldout_family": HELDOUT_FAMILY,
            "seed": SEED,
            **extra,
        }
        tmp = status_path.with_suffix(".tmp")
        tmp.write_text(json.dumps(payload, indent=2, sort_keys=True) + "\n")
        tmp.replace(status_path)

    write_status("starting")
    volume.commit()

    cmd = [
        "python", "/opt/lexsi/tinker_heldout.py",
        "--train-file", "/data/train.jsonl",
        "--eval-file", "/data/eval.jsonl",
        "--prompt-template", "/data/prompt_template.txt",
        "--output-dir", OUT,
        "--heldout-family", HELDOUT_FAMILY,
        "--seed", str(SEED),
        "--epochs", str(EPOCHS),
        "--eval-concurrency", str(EVAL_CONCURRENCY),
        "--state-checkpoint-every", str(STATE_CHECKPOINT_EVERY),
        "--checkpoint-ttl-seconds", str(CHECKPOINT_TTL_SECONDS),
        "--execute",
    ]
    if BASE_EVAL_CACHE_DIR:
        cmd += ["--base-eval-cache-dir", BASE_EVAL_CACHE_DIR]

    env = os.environ.copy()
    if VALIDATE_ONLY:
        validation_cmd = [part for part in cmd if part != "--execute"] + ["--validation-rows", "8"]
        write_status("validating_remote_image", command=validation_cmd)
        volume.commit()
        proc = subprocess.run(
            validation_cmd,
            stdout=subprocess.PIPE,
            stderr=subprocess.PIPE,
            text=True,
            env={**env, "PYTHONUNBUFFERED": "1"},
            timeout=min(1800, TIMEOUT_SECONDS),
        )
        (out_dir / "remote_validation_stdout.json").write_text(proc.stdout)
        (out_dir / "remote_validation_stderr.txt").write_text(proc.stderr)
        write_status("validation_complete" if proc.returncode == 0 else "validation_failed", returncode=proc.returncode)
        volume.commit()
        if proc.returncode != 0:
            raise RuntimeError(f"remote validation failed with exit code {proc.returncode}; see volume artifacts")
        return f"validation complete: {OUT}"
    env["PYTHONUNBUFFERED"] = "1"
    proc = subprocess.Popen(
        cmd,
        stdout=subprocess.PIPE,
        stderr=subprocess.STDOUT,
        text=True,
        bufsize=1,
        env=env,
    )

    def stream_output():
        assert proc.stdout is not None
        for line in proc.stdout:
            print(line, end="", flush=True)

    reader = threading.Thread(target=stream_output, daemon=True)
    reader.start()
    write_status("running", pid=proc.pid, command=cmd[:-1] + ["--execute"])
    volume.commit()

    last_commit = time.time()
    while proc.poll() is None:
        time.sleep(15)
        if time.time() - last_commit >= 60:
            try:
                volume.commit()
            except Exception as exc:
                print(f"[modal-controller] warning: periodic volume commit failed: {exc}", flush=True)
            last_commit = time.time()

    reader.join(timeout=10)
    rc = proc.returncode
    write_status("complete" if rc == 0 else "failed", returncode=rc)
    volume.commit()
    if rc != 0:
        raise RuntimeError(f"tinker job failed with exit code {rc}; see Modal logs and volume artifacts")
    return f"complete: {OUT}"


@app.local_entrypoint()
def main() -> None:
    call = run_job.spawn()
    print(f"spawned modal function call: {call.object_id}")
