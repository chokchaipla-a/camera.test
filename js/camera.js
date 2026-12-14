// ตัวกลางกล้อง: '60d' (WebUSB), 'webcam', 'demo' (ภาพจำลอง ใช้ลองหน้าจอ)
let mode = null, dslr = null, stream = null, video = null, live = false, loopDone = Promise.resolve(), canvas = null;

const sleep = ms => new Promise(r => setTimeout(r, ms));

export async function connect(kind) {
  await disconnect();
  if (kind === '60d') {
    if (!navigator.usb) throw new Error('เบราว์เซอร์นี้ไม่รองรับ WebUSB ให้ใช้ Chrome หรือ Edge');
    if (!self.crossOriginIsolated) throw new Error('ยังไม่มีค่า _headers: ต้องเปิดจากเว็บที่วางบน Cloudflare Pages');
    const { Camera } = await import('../vendor/gphoto2/build/camera.js');
    if (!(await navigator.usb.getDevices()).length) await Camera.showPicker();
    const cam = new Camera();
    await cam.connect();
    dslr = cam;
  } else if (kind === 'webcam') {
    stream = await navigator.mediaDevices.getUserMedia({ video: { width: { ideal: 1920 }, height: { ideal: 1080 } } });
    video = document.createElement('video');
    video.muted = true; video.playsInline = true; video.srcObject = stream;
    await video.play();
  }
  mode = kind;
}

export function connected() { return mode !== null; }

function demoFrame() {
  const c = document.createElement('canvas'); c.width = 1500; c.height = 1000;
  const g = c.getContext('2d');
  g.fillStyle = '#8d8270'; g.fillRect(0, 0, 1500, 1000);
  g.fillStyle = '#f1e4c8'; g.beginPath(); g.arc(750, 380, 190, 0, 7); g.fill();
  g.fillRect(450, 620, 600, 380);
  g.fillStyle = '#1C1A17'; g.font = '70px sans-serif'; g.textAlign = 'center';
  g.fillText('ภาพจำลอง ' + new Date().toLocaleTimeString('th-TH'), 750, 90);
  return c;
}

const toBlob = c => new Promise(r => c.toBlob(r, 'image/jpeg', 0.92));

async function frame() {
  if (mode === '60d') return createImageBitmap(await dslr.capturePreviewAsBlob());
  if (mode === 'webcam') return video;
  return demoFrame();
}

export function startLive(target, onError) {
  canvas = target; live = true;
  loopDone = (async () => {
    let fails = 0;
    while (live) {
      try {
        const f = await frame();
        canvas.width = f.videoWidth || f.width; canvas.height = f.videoHeight || f.height;
        canvas.getContext('2d').drawImage(f, 0, 0);
        if (f.close) f.close();
        fails = 0;
      } catch (e) {
        if (++fails >= 15) { live = false; onError?.(e); }
        await sleep(200);
      }
      await sleep(mode === 'demo' ? 200 : 30);
    }
  })();
}

export async function stopLive() { live = false; await loopDone; }

// คืนค่าไฟล์ภาพเต็ม 1 ใบ
export async function capture() {
  await stopLive();
  if (mode === '60d') {
    const file = await dslr.captureImageAsFile();
    if (!/\.jpe?g$/i.test(file.name)) throw new Error('กล้องส่งไฟล์ ' + file.name + ' ให้ตั้งคุณภาพภาพเป็น JPEG (ไม่ใช่ RAW)');
    return file;
  }
  const f = await frame();
  const c = document.createElement('canvas');
  c.width = f.videoWidth || f.width; c.height = f.videoHeight || f.height;
  c.getContext('2d').drawImage(f, 0, 0);
  return toBlob(c);
}

export async function disconnect() {
  await stopLive();
  try { await dslr?.disconnect(); } catch (e) { console.warn(e); }
  stream?.getTracks().forEach(t => t.stop());
  dslr = stream = video = mode = null;
}
