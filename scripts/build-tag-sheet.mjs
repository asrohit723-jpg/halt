// Writes scripts/print-tags.html: an A4 sheet of 20 Halt tags (code in large type + QR of the code).
import { writeFileSync } from 'node:fs';
import { tagCodes } from './tags.mjs';

const start = Number(process.argv[2] ?? 0);
const codes = tagCodes(200).slice(start, start + 20);
const html = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><title>Halt tags ${start + 1}-${start + 20}</title>
<script src="https://cdnjs.cloudflare.com/ajax/libs/qrcodejs/1.0.0/qrcode.min.js"></script>
<style>
  @page { size: A4; margin: 10mm; }
  body { font-family: -apple-system, system-ui, sans-serif; margin: 0; }
  .sheet { display: grid; grid-template-columns: repeat(4, 1fr); gap: 4mm; }
  .tag { border: 1px dashed #888; border-radius: 4mm; padding: 4mm; height: 50mm; display: flex; flex-direction: column;
         align-items: center; justify-content: center; gap: 2mm; break-inside: avoid; }
  .brand { font-size: 10pt; font-weight: 700; color: #2F49D1; letter-spacing: 1px; }
  .code { font-size: 15pt; font-weight: 800; letter-spacing: 1px; font-family: ui-monospace, Menlo, monospace; }
  .qr img, .qr canvas { width: 26mm !important; height: 26mm !important; }
</style></head>
<body><div class="sheet">
${codes.map((c) => `  <div class="tag"><div class="brand">HALT</div><div class="qr" data-code="${c}"></div><div class="code">${c}</div></div>`).join('\n')}
</div>
<script>
  document.querySelectorAll('.qr').forEach(function (el) {
    new QRCode(el, { text: el.dataset.code, width: 256, height: 256, correctLevel: QRCode.CorrectLevel.M });
  });
</script>
</body></html>
`;
writeFileSync(new URL('./print-tags.html', import.meta.url), html);
console.log('scripts/print-tags.html written with', codes.length, 'tags');
