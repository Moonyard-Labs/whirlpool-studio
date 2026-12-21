// Test fixtures, not an inference service. No requests leave the browser.
export function card() {
  const canvas = document.createElement('canvas');
  canvas.width = 540;
  canvas.height = 960;
  const g = canvas.getContext('2d')!;
  const bars = ['#ededdb', '#e7cf56', '#79cabb', '#6fac71', '#ae7bac', '#dc6055', '#445799'];
  bars.forEach((color, i) => {
    g.fillStyle = color;
    g.fillRect(i * 78, 0, 78, 960);
  });
  g.fillStyle = '#15161a';
  g.fillRect(0, 400, 540, 160);
  g.fillStyle = 'white';
  g.font = '28px monospace';
  g.fillText('MOCK / TEST CARD', 32, 480);
  return canvas.toDataURL().split(',')[1];
}
export async function testClip(uri: string, seconds: number) {
  if (!('VideoEncoder' in window)) throw Error('WebCodecs is required for a mock clip');
  if (seconds > 30 || seconds < 0.1) throw Error('Mock clips require a duration of 0.1–30 seconds');
  const { CanvasSource, Output, BufferTarget, WebMOutputFormat } = await import('mediabunny');
  const image = new Image();
  image.src = uri;
  await image.decode();
  const canvas = document.createElement('canvas');
  canvas.width = 540;
  canvas.height = 960;
  const ctx = canvas.getContext('2d')!;
  const source = new CanvasSource(canvas, { codec: 'vp9', bitrate: 800000 });
  const output = new Output({ format: new WebMOutputFormat(), target: new BufferTarget() });
  output.addVideoTrack(source, { frameRate: 12 });
  await output.start();
  const frames = Math.ceil(seconds * 12);
  for (let i = 0; i < frames; i++) {
    const zoom = Math.max(540 / image.width, 960 / image.height) * (1 + (0.1 * i) / frames);
    const w = image.width * zoom,
      h = image.height * zoom;
    ctx.fillStyle = 'black';
    ctx.fillRect(0, 0, 540, 960);
    ctx.drawImage(image, (540 - w) / 2, (960 - h) / 2, w, h);
    ctx.fillStyle = '#101115';
    ctx.fillRect(16, 16, 260, 44);
    ctx.font = '20px monospace';
    ctx.fillStyle = 'white';
    ctx.fillText('MOCK / NO INFERENCE', 28, 45);
    await source.add(i / 12, Math.min(1 / 12, seconds - i / 12));
  }
  await output.finalize();
  return base64(new Blob([output.target.buffer!]));
}
export function base64(blob: Blob) {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(',')[1]);
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
}
