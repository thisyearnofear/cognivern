import json, re, pathlib

cfg = json.loads(pathlib.Path('beats.json').read_text())

W = re.compile(r"[A-Za-z0-9']+")
out = ["BRAZIL SUBMISSION — LINES TO RECORD",
       "",
       "Read each beat as one take and save it as 01.wav … 10.wav in",
       "lexsi/video/brazil/assets/voice/  (48 kHz mono WAV is ideal).",
       "The phrases below are exactly what appears on screen as captions,",
       "so what you say and what a judge reads cannot drift apart.",
       "Fluff a sentence? Repeat just that sentence in the same take.",
       "Then run: python3 tools/retime.py — the film re-times itself to your voice.",
       ""]

for i, b in enumerate(cfg["beats"], 1):
    n = len(W.findall(b["text"]))
    out.append("-- %02d  ->  %s   (%d words)" % (i, b["voice"].split("/")[-1], n))
    for line in re.split(r"(?<=[.!?:;])\s+", b["text"]):
        out.append("   " + line.strip())
    out.append("")

pathlib.Path("/Users/udingethe/Downloads/brazil-lines-to-record.txt").write_text("\n".join(out))

cap = pathlib.Path("compositions/captions.html").read_text()
print("wrote ~/Downloads/brazil-lines-to-record.txt")
print("caption groups on screen:", cap.count('class="caption-group'))
print("total words:", sum(len(W.findall(b["text"])) for b in cfg["beats"]))
