#!/usr/bin/env bash
# Generate one 16:9 atmospheric plate in Frevana ReGen and file it as assets/plates/<name>.jpg
#
#   ./tools/gen-plate.sh "close-up of a brass gate valve turned shut" 02-guard
#
# Plates are mood, never evidence: the style suffix forbids text, numbers,
# interface, charts and people, so nothing generated here can be mistaken for a
# measurement. Every number in the film is drawn from the logs.
set -euo pipefail
cd "$(dirname "$0")/.."

SUBJECT="$1"
NAME="$2"
PROMPT_FILE=/tmp/hf-plate-prompt.txt
mkdir -p assets/plates

printf '%s. Muted charcoal and amber palette with a faint cool teal in the shadows, fine film grain, shallow depth of field, restrained editorial documentary photography. Absolutely no text, no numbers, no screens showing interfaces, no logos, no charts, no people anywhere in frame.' "$SUBJECT" > "$PROMPT_FILE"

BEFORE=$(ls -t ~/Downloads/image-clone-*.png 2>/dev/null | head -1 || true)

ego-browser nodejs <<'EOF' 2>&1 | tail -4
const fs = await import("node:fs/promises");
const prompt = await fs.readFile("/tmp/hf-plate-prompt.txt", "utf8");
const task = await taskSpace("brazil video media");
const page = task.page("p1");

// the preview pane hides the composer, so close it before writing a new prompt
await page.evaluate(() => {
  const close = [...document.querySelectorAll("button")].find(x => (x.textContent || "").trim() === "Close");
  if (close) close.click();
});
await page.waitForTimeout(1200);

await page.fill('css:textarea[aria-label="Adapted prompt"]', prompt);
const before = await page.evaluate(() => document.querySelector('button[aria-label*="credits"]')?.getAttribute("aria-label") || null);
await page.evaluate(() => {
  const b = [...document.querySelectorAll("button")].find(x => (x.textContent || "").trim() === "Generate");
  if (b) b.click();
});

// wait for the balance to drop: that is the signal the job actually started
let after = before;
for (let i = 0; i < 40; i++) {
  await page.waitForTimeout(2000);
  after = await page.evaluate(() => document.querySelector('button[aria-label*="credits"]')?.getAttribute("aria-label") || null);
  if (after !== before) break;
}
await page.waitForTimeout(12000);   // let the picture finish rendering

await page.evaluate(() => {
  const b = [...document.querySelectorAll("button")].find(x => (x.textContent || "").trim() === "Download");
  if (b) b.click();
});
await page.waitForTimeout(7000);
console.log({ before, after });
EOF

NEW=$(ls -t ~/Downloads/image-clone-*.png 2>/dev/null | head -1)
if [ -z "$NEW" ] || [ "$NEW" = "$BEFORE" ]; then
  echo "no new download for $NAME" >&2
  exit 1
fi
mv "$NEW" "assets/plates/$NAME.png"
ffmpeg -y -loglevel error -i "assets/plates/$NAME.png" -q:v 3 "assets/plates/$NAME.jpg" && rm "assets/plates/$NAME.png"
echo "plate: assets/plates/$NAME.jpg ($(du -h "assets/plates/$NAME.jpg" | cut -f1))"
