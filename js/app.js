import * as cam from './camera.js';

const $ = id => document.getElementById(id);
const SHOTS = 3;
const defaults = { name: 'ทดสอบ', date: 'ทดสอบ', pin: '1234', twoUp: true };
let settings = { ...defaults };
try { Object.assign(settings, JSON.parse(localStorage.getItem('booth') || '{}')); } catch {}
let size = '2x6', shots = [], finalBlob = null, code = '', busy = false;

function show(id) {
  document.querySelectorAll('.screen').forEach(s => s.classList.toggle('active', s.id === id));
}
function applySettings() {
  $('eventName').textContent = settings.name;
  $('eventDate').textContent = settings.date;
}

// ---------- ประกอบรูป (300 dpi) ----------
const LAYOUT = {
  '2x6': { w: 600, h: 1800, slots: [[30,40,540,450],[30,520,540,450],[30,1000,540,450]], footer: 1625 },
  '4x6': { w: 1200, h: 1800, slots: [[50,50,1100,825],[50,905,535,600],[615,905,535,600]], footer: 1655 },
};
function cover(g, img, [x, y, w, h]) {
  const s = Math.max(w / img.width, h / img.height), sw = w / s, sh = h / s;
  g.drawImage(img, (img.width - sw) / 2, (img.height - sh) / 2, sw, sh, x, y, w, h);
  g.strokeStyle = '#C6A15B'; g.lineWidth = 8; g.strokeRect(x, y, w, h);
}
async function compose() {
  const L = LAYOUT[size], c = document.createElement('canvas');
  c.width = L.w; c.height = L.h;
  const g = c.getContext('2d');
  g.fillStyle = '#F8F4EA'; g.fillRect(0, 0, L.w, L.h);
  for (let i = 0; i < SHOTS; i++) {
    const bmp = await createImageBitmap(shots[i]);
    cover(g, bmp, L.slots[i]); bmp.close();
  }
  g.strokeStyle = '#C6A15B'; g.lineWidth = 12; g.strokeRect(10, 10, L.w - 20, L.h - 20);
  g.strokeStyle = '#1C1A17'; g.lineWidth = 2; g.strokeRect(22, 22, L.w - 44, L.h - 44);
  g.fillStyle = '#1C1A17'; g.textAlign = 'center';
  g.font = `${size === '2x6' ? 56 : 80}px Georgia, "Noto Serif Thai", serif`;
  g.fillText(settings.name, L.w / 2, L.footer, L.w - 80);
  g.fillStyle = '#7a6231';
  g.font = `${size === '2x6' ? 32 : 42}px Georgia, "Noto Serif Thai", serif`;
  g.fillText(settings.date, L.w / 2, L.footer + 80, L.w - 80);
  return c;
}
// ตัวอย่างความละเอียดต่ำ ฝังลายน้ำลงในภาพ
function watermarked(full) {
  const c = $('preview');
  c.width = full.width / 3; c.height = full.height / 3;
  const g = c.getContext('2d');
  g.drawImage(full, 0, 0, c.width, c.height);
  g.save(); g.translate(c.width / 2, c.height / 2); g.rotate(-Math.PI / 6);
  g.font = 'bold 34px sans-serif'; g.textAlign = 'center';
  g.fillStyle = 'rgba(255,255,255,.6)'; g.strokeStyle = 'rgba(0,0,0,.45)'; g.lineWidth = 1;
  for (let y = -c.height; y <= c.height; y += 90)
    for (let x = -c.width; x <= c.width; x += 240) { g.fillText('ตัวอย่าง', x, y); g.strokeText('ตัวอย่าง', x, y); }
  g.restore();
}

// ---------- ถ่าย ----------
const sleep = ms => new Promise(r => setTimeout(r, ms));
function camError(e) {
  console.error(e);
  $('shootMsg').textContent = 'กล้องมีปัญหา: ' + (e.message || e);
  $('retryBtn').hidden = false;
}
async function shoot() {
  if (busy) return;
  busy = true; shots = []; finalBlob = null;
  show('shoot'); $('shootMsg').textContent = ''; $('retryBtn').hidden = true;
  try {
    for (let i = 0; i < SHOTS; i++) {
      $('shotNo').textContent = `ช็อตที่ ${i + 1} / ${SHOTS}`;
      cam.startLive($('live'), e => console.warn(e));
      for (let n = 3; n > 0; n--) { $('count').textContent = n; await sleep(1000); }
      $('count').textContent = '📸';
      shots.push(await cam.capture());
      $('count').textContent = '';
    }
    const full = await compose();
    watermarked(full);
    finalBlob = await new Promise(r => full.toBlob(r, 'image/jpeg', 0.95));
    show('review');
  } catch (e) { $('count').textContent = ''; camError(e); }
  finally { busy = false; }
}

// ---------- ปริ้น / บันทึกไฟล์ ----------
function save(blob, name) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob); a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 60000);
}
async function print() {
  const two = size === '2x6' && settings.twoUp;
  const area = $('printArea');
  area.querySelectorAll('img').forEach(i => URL.revokeObjectURL(i.src));
  area.innerHTML = '';
  for (let i = 0; i < (two ? 2 : 1); i++) {
    const img = new Image(); img.src = URL.createObjectURL(finalBlob);
    await img.decode(); area.appendChild(img);
  }
  const width = size === '4x6' || two ? '4in' : '2in';
  $('pageStyle').textContent = `@page{size:${width} 6in;margin:0}`;
  area.style.setProperty('--pw', size === '4x6' ? '4in' : '2in');
  window.print();
}

// ---------- ปุ่ม ----------
document.querySelectorAll('[data-size]').forEach(b => b.onclick = () => {
  size = b.dataset.size;
  document.querySelectorAll('[data-size]').forEach(x => x.classList.toggle('on', x === b));
});
$('startBtn').onclick = () => show('setup');
$('goBtn').onclick = async () => {
  $('setupMsg').textContent = 'กำลังเชื่อมต่อกล้อง...';
  $('goBtn').disabled = true;
  try {
    const kind = $('camKind').value;
    if (!cam.connected() || kind !== $('goBtn').dataset.kind) { await cam.connect(kind); $('goBtn').dataset.kind = kind; }
    $('live').classList.toggle('mirror', kind !== 'demo');
    $('setupMsg').textContent = '';
    shoot();
  } catch (e) { $('setupMsg').textContent = 'เชื่อมต่อไม่ได้: ' + (e.message || e); }
  finally { $('goBtn').disabled = false; }
};
$('retryBtn').onclick = async () => { await cam.disconnect(); show('setup'); };
$('retakeBtn').onclick = shoot;
$('useBtn').onclick = () => { $('pin').value = ''; $('guestCode').value = ''; $('paid').checked = false; $('payMsg').textContent = ''; show('pay'); };
$('confirmBtn').onclick = () => {
  code = $('guestCode').value.trim().toUpperCase();
  const err = $('pin').value !== settings.pin ? 'รหัส Admin ไม่ถูกต้อง'
    : !$('paid').checked ? 'ยังไม่ได้ติ๊กว่ารับเงินแล้ว'
    : !/^[A-Z0-9]{6,12}$/.test(code) ? 'รหัสแขกต้องเป็นตัวอังกฤษหรือตัวเลข 6-12 ตัว' : '';
  $('payMsg').textContent = err;
  if (!err) { $('doneCode').textContent = code; show('done'); }
};
$('backBtn').onclick = () => show('review');
$('printBtn').onclick = print;
$('saveBtn').onclick = async () => {
  save(finalBlob, `${code}_frame.jpg`);
  for (let i = 0; i < SHOTS; i++) { await sleep(400); save(shots[i], `${code}_photo${i + 1}.jpg`); }
};
$('homeBtn').onclick = () => { shots = []; finalBlob = null; code = ''; show('home'); };
$('adminBtn').onclick = () => { $('loginPin').value = ''; $('loginMsg').textContent = ''; show('adminLogin'); $('loginPin').focus(); };
$('loginBack').onclick = () => show('home');
function tryLogin() {
  if ($('loginPin').value !== settings.pin) { $('loginMsg').textContent = 'รหัสไม่ถูกต้อง'; return; }
  $('sName').value = settings.name; $('sDate').value = settings.date;
  $('sPin').value = settings.pin; $('sTwo').checked = settings.twoUp; show('admin');
}
$('loginBtn').onclick = tryLogin;
$('loginPin').onkeydown = e => { if (e.key === 'Enter') tryLogin(); };
$('saveSettings').onclick = () => {
  settings = { name: $('sName').value.trim() || 'ทดสอบ', date: $('sDate').value.trim() || 'ทดสอบ',
    pin: $('sPin').value.trim() || '1234', twoUp: $('sTwo').checked };
  try { localStorage.setItem('booth', JSON.stringify(settings)); } catch {}
  applySettings(); show('home');
};
applySettings();
