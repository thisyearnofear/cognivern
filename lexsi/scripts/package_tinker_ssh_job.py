#!/usr/bin/env python3
"""Package and optionally launch one resumable Tinker Lexsi job on an SSH host."""

import argparse
import hashlib
import json
import os
import shlex
import shutil
import subprocess
import sys
import tarfile
import tempfile
from datetime import datetime, timezone
from pathlib import Path

LEXSI_DIR = Path(__file__).resolve().parent.parent

REQUIREMENTS = """--extra-index-url https://download.pytorch.org/whl/cpu
torch==2.15.0+cpu
tinker==0.40.1
tinker-cookbook==0.7.1
pydantic==2.14.4
pydantic-core==2.50.5
numpy==2.5.5
transformers==5.24.1
tokenizers==0.23.3
"""

RUNNER = r'''#!/usr/bin/env python3
import json
import subprocess
import sys
import time
from datetime import datetime, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parent
STATE = ROOT / "controller_state.json"
HARNESS_LOG = ROOT / "harness.log"
MAX_FAILURES = 8


def utcnow():
    return datetime.now(timezone.utc).isoformat()


def write_state(status, **extra):
    payload = {"status": status, "updated_at": utcnow(), **extra}
    tmp = STATE.with_suffix(".tmp")
    tmp.write_text(json.dumps(payload, indent=2, sort_keys=True) + "\n")
    tmp.replace(STATE)


def main():
    job = json.loads((ROOT / "job.json").read_text())
    out_dir = ROOT / "output"
    manifest = out_dir / "artifact_manifest.json"
    if manifest.exists():
        write_state("complete", note="artifact manifest already present")
        return 0
    cmd = [
        sys.executable,
        str(ROOT / "tinker_heldout.py"),
        "--train-file", str(ROOT / "data" / "train.jsonl"),
        "--eval-file", str(ROOT / "data" / "eval.jsonl"),
        "--prompt-template", str(ROOT / "data" / "prompt_template.txt"),
        "--output-dir", str(out_dir),
        "--heldout-family", job["heldout_family"],
        "--seed", str(job["seed"]),
        "--epochs", str(job["epochs"]),
        "--eval-concurrency", str(job["eval_concurrency"]),
        "--state-checkpoint-every", str(job["state_checkpoint_every"]),
        "--checkpoint-ttl-seconds", str(job["checkpoint_ttl_seconds"]),
        "--execute",
    ]
    failures = 0
    while failures < MAX_FAILURES:
        write_state("running", failures=failures, command=cmd[:-1] + ["--execute"])
        with HARNESS_LOG.open("a") as log:
            log.write(f"\n--- harness start {utcnow()} failure_count={failures} ---\n")
            log.flush()
            proc = subprocess.Popen(cmd, stdout=log, stderr=subprocess.STDOUT)
            rc = proc.wait()
            log.write(f"--- harness exit {utcnow()} rc={rc} ---\n")
        if rc == 0:
            write_state("complete", failures=failures)
            return 0
        failures += 1
        write_state("retry_wait", failures=failures, last_returncode=rc)
        time.sleep(min(300, 30 * failures))
    write_state("failed", failures=failures)
    return 1


if __name__ == "__main__":
    raise SystemExit(main())
'''

RUN_SH = r'''#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
if [ ! -f ../tinker.env ]; then
  echo "missing ../tinker.env with TINKER_API_KEY" >&2
  exit 3
fi
set -a
. ../tinker.env
set +a
if [ ! -x ../venv/bin/python ]; then
  echo "missing ../venv; bootstrap incomplete" >&2
  exit 4
fi
exec ../venv/bin/python runner.py
'''


def sha256_file(path: Path) -> str:
    return hashlib.sha256(path.read_bytes()).hexdigest()


def run(cmd, **kwargs):
    return subprocess.run(cmd, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True, **kwargs)


def main(argv=None) -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--ssh-host", required=True, help="SSH host alias; no connection is made unless --execute is passed")
    parser.add_argument("--train-file", required=True)
    parser.add_argument("--eval-file", required=True)
    parser.add_argument("--prompt-template", default="colab/staging/prompt_template.txt")
    parser.add_argument("--app", required=True)
    parser.add_argument("--heldout-family", required=True)
    parser.add_argument("--seed", type=int, required=True)
    parser.add_argument("--epochs", type=int, default=1)
    parser.add_argument("--eval-concurrency", type=int, default=16)
    parser.add_argument("--state-checkpoint-every", type=int, default=50)
    parser.add_argument("--checkpoint-ttl-seconds", type=int, default=7 * 24 * 3600)
    parser.add_argument("--remote-root", default="lexsi-tinker-jobs")
    parser.add_argument("--install-credentials", action="store_true", help="copy the local default Tinker API key to the remote host with mode 0600")
    parser.add_argument("--execute", action="store_true", help="write to the SSH host and launch the detached controller")
    args = parser.parse_args(argv)

    if args.epochs != 1:
        raise SystemExit("only the frozen one-epoch regime may be launched")

    inputs = {
        "train": LEXSI_DIR / args.train_file,
        "eval": LEXSI_DIR / args.eval_file,
        "prompt": LEXSI_DIR / args.prompt_template,
        "harness": LEXSI_DIR / "tinker_heldout.py",
    }
    missing = [f"{name}: {path}" for name, path in inputs.items() if not path.exists()]
    stamp = datetime.now(timezone.utc).strftime("%Y%m%dT%H%M%SZ")
    bundle_root = LEXSI_DIR / "results" / "tinker-ssh-bundles" / f"{args.app}-{stamp}"
    plan = {
        "execute": args.execute,
        "ssh_host": args.ssh_host,
        "app": args.app,
        "missing": missing,
        "bundle_root": str(bundle_root),
        "independence_note": "after launch, a host-side runner supervises the resumable Tinker harness independently of this laptop; host reboot still requires relaunch/resume",
    }
    if missing:
        print(json.dumps(plan, indent=2, sort_keys=True))
        return 2

    data_dir = bundle_root / "data"
    data_dir.mkdir(parents=True, exist_ok=False)
    shutil.copyfile(inputs["harness"], bundle_root / "tinker_heldout.py")
    shutil.copyfile(inputs["train"], data_dir / "train.jsonl")
    shutil.copyfile(inputs["eval"], data_dir / "eval.jsonl")
    shutil.copyfile(inputs["prompt"], data_dir / "prompt_template.txt")
    (bundle_root / "requirements.txt").write_text(REQUIREMENTS)
    (bundle_root / "runner.py").write_text(RUNNER)
    (bundle_root / "run.sh").write_text(RUN_SH)
    os.chmod(bundle_root / "run.sh", 0o755)
    job = {
        "app": args.app,
        "heldout_family": args.heldout_family,
        "seed": args.seed,
        "epochs": args.epochs,
        "eval_concurrency": args.eval_concurrency,
        "state_checkpoint_every": args.state_checkpoint_every,
        "checkpoint_ttl_seconds": args.checkpoint_ttl_seconds,
        "input_hashes": {
            "train": sha256_file(data_dir / "train.jsonl"),
            "eval": sha256_file(data_dir / "eval.jsonl"),
            "prompt_template": sha256_file(data_dir / "prompt_template.txt"),
            "harness": sha256_file(bundle_root / "tinker_heldout.py"),
        },
    }
    (bundle_root / "job.json").write_text(json.dumps(job, indent=2, sort_keys=True) + "\n")

    tar_path = bundle_root.with_suffix(".tar.gz")
    with tarfile.open(tar_path, "w:gz") as tf:
        for path in sorted(bundle_root.rglob("*")):
            tf.add(path, arcname=path.relative_to(bundle_root), recursive=False)
    tar_hash = sha256_file(tar_path)
    plan.update({"bundle_tar": str(tar_path), "bundle_sha256": tar_hash})

    if not args.execute:
        print(json.dumps(plan, indent=2, sort_keys=True))
        return 0

    remote_job_dir = f"{args.remote_root}/{args.app}"
    ssh = ["ssh", args.ssh_host]
    scp = ["scp"]
    steps = []
    mkdir = run(ssh + [f"mkdir -p {shlex.quote(remote_job_dir)}"])
    steps.append({"step": "mkdir", "returncode": mkdir.returncode, "output": mkdir.stdout[-1000:]})
    if mkdir.returncode == 0:
        copy = run(scp + [str(tar_path), f"{args.ssh_host}:{remote_job_dir}/bundle.tar.gz"])
        steps.append({"step": "copy_bundle", "returncode": copy.returncode, "output": copy.stdout[-1000:]})
    if steps[-1]["returncode"] == 0 and args.install_credentials:
        creds_path = Path.home() / ".tinker" / "credentials.json"
        creds = json.loads(creds_path.read_text())
        key_record = creds["keys"][str(creds.get("default", creds.get("default_key")))]
        key = key_record.get("key") or key_record.get("api_key")
        if not key:
            raise SystemExit("could not locate default Tinker API key in local credentials")
        with tempfile.NamedTemporaryFile("w", delete=False) as tmp:
            tmp.write(f"TINKER_API_KEY={key}\n")
            tmp_path = tmp.name
        os.chmod(tmp_path, 0o600)
        try:
            copy_key = run(scp + [tmp_path, f"{args.ssh_host}:{remote_job_dir}/tinker.env"])
            steps.append({"step": "copy_credentials", "returncode": copy_key.returncode, "output": copy_key.stdout[-1000:]})
        finally:
            Path(tmp_path).unlink(missing_ok=True)
    if steps[-1]["returncode"] == 0:
        bootstrap = "\n".join([
            "set -e",
            f"cd {shlex.quote(remote_job_dir)}",
            "if [ -f bundle/controller.pid ] && kill -0 $(cat bundle/controller.pid) 2>/dev/null; then echo already-running; exit 0; fi",
            "mkdir -p bundle",
            "tar -xzf bundle.tar.gz -C bundle",
            "if [ ! -x venv/bin/python ]; then python3 -m venv venv && venv/bin/pip install -r bundle/requirements.txt; fi",
            "if [ ! -f tinker.env ]; then echo missing-tinker-env >&2; exit 5; fi",
            "chmod 600 tinker.env",
            "cd bundle",
            "nohup ./run.sh > controller.out 2>&1 < /dev/null &",
            "echo $! > controller.pid",
        ])
        launch = run(ssh + [bootstrap], timeout=1800)
        steps.append({"step": "bootstrap_launch", "returncode": launch.returncode, "output": launch.stdout[-2000:]})

    result = {**plan, "steps": steps, "launched": bool(steps and steps[-1]["returncode"] == 0)}
    record_path = bundle_root.with_suffix(".launch.json")
    record_path.write_text(json.dumps(result, indent=2, sort_keys=True) + "\n")
    safe_result = dict(result)
    print(json.dumps(safe_result, indent=2, sort_keys=True))
    return 0 if result["launched"] else 1


if __name__ == "__main__":
    sys.exit(main())
