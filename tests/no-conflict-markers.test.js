// Không file nào của web còn dấu xung đột git (<<<<<<< / ======= / >>>>>>>): node tests/no-conflict-markers.test.js
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
const bad = [];
function walk(dir) {
  fs.readdirSync(dir, { withFileTypes: true }).forEach(function (d) {
    if (d.name === 'node_modules' || d.name.startsWith('.') || d.name === 'android-app') return;
    const p = path.join(dir, d.name);
    if (d.isDirectory()) return walk(p);
    if (!/\.(html|css|js|md|json|ts)$/.test(d.name)) return;
    const s = fs.readFileSync(p, 'utf8');
    if (/^(<{7} |>{7} |={7}$)/m.test(s)) bad.push(path.relative(root, p));
  });
}
walk(root);
if (bad.length) { console.error('✗ Còn dấu xung đột git: ' + bad.join(', ')); process.exit(1); }
console.log('✓ Không còn dấu xung đột git. Tất cả đạt.');
