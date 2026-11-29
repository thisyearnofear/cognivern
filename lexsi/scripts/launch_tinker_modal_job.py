#!/usr/bin/env python3
"""Launch one detached Modal control-plane job for the Tinker Lexsi harness."""

import argparse
import json
import os
import subprocess
import sys
from datetime import datetime, timezone
from pathlib import Path

LEXSI_DIR = Path(__file__).resolve().parent.parent


def main(argv=None) -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--train-file", required=True)
    parser.add_argument("--eval-file", required=True)
    parser.add_argument("--prompt-template", default="colab/staging/prompt_template.txt")
    parser.add_argument("--out", required=True, help="output path inside the Modal volume, beginning with /artifacts")
    parser.add_argument("--app", required=True)
    parser.add_argument("--heldout-family", required=True)
    parser.add_argument("--seed", type=int, required=True)
    parser.add_argument("--epochs", type=int, default=1)
    parser.add_argument("--eval-concurrency", type=int, default=16)
    parser.add_argument("--state-checkpoint-every", type=int, default=50)
    parser.add_argument("--checkpoint-ttl-seconds", type=int, default=7 * 24 * 3600)
    parser.add_argument("--base-eval-cache-dir", default="")
    parser.add_argument("--modal-timeout-seconds", type=int, default=8 * 60 * 60)
    parser.add_argument("--execute", action="store_true", help="actually launch; default is a validation-only dry run")
    parser.add_argument("--validate-remote", action="store_true", help="remote Modal dependency/data validation only; no Tinker training or sampling")
    args = parser.parse_args(argv)

    if args.epochs != 1:
        raise SystemExit("only the frozen one-epoch regime may be launched")
    if not args.out.startswith("/artifacts/"):
        raise SystemExit("--out must be an absolute path inside the mounted artifact volume")

    paths = {
        "train": LEXSI_DIR / args.train_file,
        "eval": LEXSI_DIR / args.eval_file,
        "prompt": LEXSI_DIR / args.prompt_template,
        "harness": LEXSI_DIR / "tinker_heldout.py",
        "modal_wrapper": LEXSI_DIR / "modal_tinker_job.py",
    }
    missing = [f"{name}: {path}" for name, path in paths.items() if not path.exists()]
    env = os.environ.copy()
    env.update({
        "LEXSI_TINKER_APP": args.app,
        "LEXSI_TINKER_TRAIN": args.train_file,
        "LEXSI_TINKER_EVAL": args.eval_file,
        "LEXSI_TINKER_PROMPT": args.prompt_template,
        "LEXSI_TINKER_OUT": args.out,
        "LEXSI_TINKER_HELDOUT_FAMILY": args.heldout_family,
        "LEXSI_TINKER_SEED": str(args.seed),
        "LEXSI_TINKER_EPOCHS": str(args.epochs),
        "LEXSI_TINKER_EVAL_CONCURRENCY": str(args.eval_concurrency),
        "LEXSI_TINKER_STATE_CHECKPOINT_EVERY": str(args.state_checkpoint_every),
        "LEXSI_TINKER_CHECKPOINT_TTL_SECONDS": str(args.checkpoint_ttl_seconds),
        "LEXSI_TINKER_BASE_EVAL_CACHE_DIR": args.base_eval_cache_dir,
        "LEXSI_TINKER_MODAL_TIMEOUT_SECONDS": str(args.modal_timeout_seconds),
        "LEXSI_TINKER_VALIDATE_ONLY": "1" if args.validate_remote else "",
    })
    plan = {
        "execute": args.execute,
        "validate_remote": args.validate_remote,
        "app": args.app,
        "out": args.out,
        "missing": missing,
        "modal_command": ["modal", "run", "--detach", "modal_tinker_job.py"],
        "independence_note": "once spawned, the Modal remote function sequences Tinker operations independently of this laptop",
    }
    if missing:
        print(json.dumps(plan, indent=2, sort_keys=True))
        return 2
    if not args.execute:
        print(json.dumps(plan, indent=2, sort_keys=True))
        return 0

    log_dir = LEXSI_DIR / "results" / "tinker-remote-launches"
    log_dir.mkdir(parents=True, exist_ok=True)
    stamp = datetime.now(timezone.utc).strftime("%Y%m%dT%H%M%SZ")
    log_path = log_dir / f"{args.app}-{stamp}.log"
    with log_path.open("w") as log:
        proc = subprocess.run(
            ["modal", "run", "--detach", "modal_tinker_job.py"],
            cwd=LEXSI_DIR,
            env=env,
            stdout=log,
            stderr=subprocess.STDOUT,
            timeout=300,
        )
    record = {
        "app": args.app,
        "out": args.out,
        "returncode": proc.returncode,
        "launch_log": str(log_path),
        "launched_at": stamp,
        "config": {k: v for k, v in env.items() if k.startswith("LEXSI_TINKER_")},
    }
    record_path = log_dir / f"{args.app}-{stamp}.json"
    record_path.write_text(json.dumps(record, indent=2, sort_keys=True) + "\n")
    print(json.dumps({**record, "config": "redacted-from-stdout", "record": str(record_path)}, indent=2, sort_keys=True))
    return proc.returncode


if __name__ == "__main__":
    sys.exit(main())
