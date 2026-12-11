#!/usr/bin/env python3
"""Render the submission write-up to a PDF that is exactly two pages.

The hackathon form asks for a two-page write-up as a PDF, so the page count is a
hard requirement rather than an accident of typography. This script renders the
Markdown through Google Chrome, then asserts the result has two pages and that
every section heading survived the conversion. If the content grows past two
pages the script fails loudly instead of silently submitting three.

Usage: python3 build-writeup-pdf.py [--out PATH] [--font-pt 9.4]
"""

from __future__ import annotations

import argparse
import html
import pathlib
import re
import shutil
import subprocess
import sys
import tempfile

HERE = pathlib.Path(__file__).resolve()
REPO = HERE.parents[4]
SOURCE = REPO / "docs" / "HACKATHON_WRITEUP_SUBMISSION.md"
CHROME = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"

HEADER = "AI Alignment Hackathon in Brazil — online track · Udi Ngethe"
FOOTER = "github.com/thisyearnofear/cognivern · branch brazil-2026/contagion-submission"

CSS = """
@page { size: A4; margin: 13mm 14mm 12mm 14mm; }
* { box-sizing: border-box; }
body { margin: 0; font-family: "Charter", "Iowan Old Style", Georgia, serif;
       font-size: %(font)spt; line-height: 1.30; color: #14161a; }
.masthead { display: flex; justify-content: space-between; gap: 8mm;
            border-bottom: 0.6pt solid #b9bcc4; padding-bottom: 1.6mm; margin-bottom: 3.4mm;
            font-family: "Helvetica Neue", Arial, sans-serif; font-size: 6.9pt;
            letter-spacing: 0.02em; color: #5c6270; }
h1 { font-size: 19pt; line-height: 1.05; margin: 0 0 1.2mm; letter-spacing: -0.01em; }
h1 + p { font-size: 10.2pt; font-style: italic; margin: 0 0 3.2mm; color: #3b4252; }
h2 { font-family: "Helvetica Neue", Arial, sans-serif; font-size: 8.6pt;
     text-transform: uppercase; letter-spacing: 0.07em; color: #2b3a55;
     margin: 3.4mm 0 1.2mm; page-break-after: avoid; }
p { margin: 0 0 1.9mm; text-align: justify; hyphens: auto; }
strong { font-weight: 700; }
code { font-family: "SF Mono", Menlo, monospace; font-size: 0.88em;
       background: #f1f2f5; padding: 0 0.6mm; border-radius: 0.6mm; }
table { width: 100%%; border-collapse: collapse; margin: 1.4mm 0 2.4mm;
        font-family: "Helvetica Neue", Arial, sans-serif; font-size: 7.4pt;
        page-break-inside: avoid; }
th { text-align: left; border-bottom: 0.7pt solid #2b3a55; padding: 0.9mm 1.4mm;
     font-weight: 700; }
td { border-bottom: 0.4pt solid #d8dae0; padding: 0.8mm 1.4mm; vertical-align: top; }
ol { margin: 0 0 1.9mm; padding-left: 5mm; }
li { margin-bottom: 0.9mm; text-align: justify; }
a { color: #1a4d8f; text-decoration: none; word-break: break-all; }
""" % {"font": "FONT_PT"}


def build_html(markdown_text: str, font_pt: float) -> str:
    import markdown

    body = markdown.markdown(markdown_text, extensions=["tables", "fenced_code"])
    css = CSS.replace("FONT_PT", f"{font_pt}")
    return (
        "<!doctype html><html><head><meta charset='utf-8'>"
        f"<style>{css}</style></head><body>"
        f"<div class='masthead'><span>{html.escape(HEADER)}</span>"
        f"<span>{html.escape(FOOTER)}</span></div>"
        f"{body}</body></html>"
    )


def render(html_text: str, out_path: pathlib.Path) -> None:
    # /tmp, not the default temp dir: Chrome cannot create its profile under the
    # per-user sandboxed temp path on macOS, and hangs instead of erroring.
    with tempfile.TemporaryDirectory(dir="/tmp") as tmpdir:
        tmp = tmpdir
        src = pathlib.Path(tmpdir) / "writeup.html"
        src.write_text(html_text, encoding="utf-8")
        staged = pathlib.Path(tmpdir) / "writeup.pdf"
        chrome = subprocess.run(
            [
                CHROME,
                "--headless=new",
                "--disable-gpu",
                "--no-sandbox",
                # a private profile: a shared default one contends with the user's
                # browser and makes a headless print hang instead of failing
                f"--user-data-dir={pathlib.Path(tmpdir) / 'chrome-profile'}",
                "--no-pdf-header-footer",
                "--virtual-time-budget=4000",
                f"--print-to-pdf={staged}",
                src.as_uri(),
            ],
            capture_output=True,
            text=True,
            timeout=180,
        )
        if not staged.exists():
            raise SystemExit(f"chrome produced no pdf\n{chrome.stderr[-800:]}")
        out_path.parent.mkdir(parents=True, exist_ok=True)
        shutil.copyfile(staged, out_path)


def page_count(pdf: pathlib.Path) -> tuple[int, str]:
    from pypdf import PdfReader

    reader = PdfReader(str(pdf))
    text = "\n".join((p.extract_text() or "") for p in reader.pages)
    return len(reader.pages), text


def main() -> int:
    ap = argparse.ArgumentParser()
    default_out = pathlib.Path.home() / "Downloads" / "brazil-writeup.pdf"
    ap.add_argument("--out", type=pathlib.Path, default=default_out)
    ap.add_argument("--font-pt", type=float, default=10.8)
    args = ap.parse_args()

    markdown_text = SOURCE.read_text(encoding="utf-8")
    html_text = build_html(markdown_text, args.font_pt)
    render(html_text, args.out)
    pages, text = page_count(args.out)

    headings = re.findall(r"^## (.+)$", markdown_text, flags=re.M)
    # headings render uppercase, so compare case-insensitively on the leading word
    flat = re.sub(r"\s+", " ", text).casefold()
    missing = [h for h in headings if h.split()[0].strip("*").casefold() not in flat]

    words = len(re.findall(r"\w+", markdown_text))
    print(f"source : {SOURCE.relative_to(REPO)} ({words} words, {len(headings)} sections)")
    print(f"pdf    : {args.out} ({pages} page(s), {args.out.stat().st_size} bytes)")
    if missing:
        print(f"missing sections in pdf text: {missing}", file=sys.stderr)
        return 1
    if pages != 2:
        print(f"expected exactly 2 pages, got {pages}", file=sys.stderr)
        return 1
    print("gate   : 2 pages, all sections present")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
