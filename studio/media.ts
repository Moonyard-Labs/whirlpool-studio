import { createHash } from 'node:crypto';
import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { assetName, inputs, isVideo, type Story, type Shot, type Take } from './model.ts';

export const hash = (b: Buffer | string) => createHash('sha256').update(b).digest('hex');
function extension(b: Buffer) {
  const signature = b.subarray(0, 12).toString('hex');
  if (signature.startsWith('89504e470d0a1a0a')) return 'png';
  if (signature.startsWith('ffd8ff')) return 'jpg';
  if (signature.startsWith('1a45dfa3')) return 'webm';
  if (b.toString('ascii', 4, 8) === 'ftyp') return 'mp4';
  if (b.toString('ascii', 0, 4) === 'RIFF' && b.toString('ascii', 8, 12) === 'WEBP') return 'webp';
  throw Error('Expected PNG, JPEG, WebP, WebM or MP4');
}
export function storeMedia(dir: string, b: Buffer, imageOnly = false) {
  const file = hash(b) + '.' + extension(b);
  if (imageOnly && isVideo(file)) throw Error('Choose a PNG, JPEG or WebP image');
  mkdirSync(join(dir, 'media'), { recursive: true });
  const path = join(dir, 'media', file);
  if (!existsSync(path)) writeFileSync(path, b, { flag: 'wx' });
  else if (hash(readFileSync(path)) !== hash(b)) throw Error('Media checksum mismatch');
  return file;
}
export function register(dir: string, s: Shot, b: Buffer, source: string, input = inputs(s)): Take {
  const file = storeMedia(dir, b);
  const take = { id: crypto.randomUUID(), file, source, created: new Date().toISOString(), input };
  s.takes.push(take);
  return take;
}
export function compose(dir: string, story: Story, width: number, height: number) {
  const folder = join(dir, 'cuts', crypto.randomUUID());
  let start = 0;
  const clips: string[] = [],
    files = new Set<string>();
  for (const s of story.shots) {
    const t = s.takes.find((t) => t.id === s.approvedTake);
    const end = start + s.duration;
    if (t) {
      const file = assetName.parse(t.file);
      files.add(file);
      clips.push(
        '      <' +
          (isVideo(file) ? 'video' : 'image') +
          ' id="shot-' +
          s.id +
          '" src="' +
          file +
          '" width={' +
          width +
          '} height={' +
          height +
          '} start={' +
          start +
          '} end={' +
          end +
          '} />',
      );
    }
    start = end;
  }
  if (!clips.length) throw Error('Approve at least one take first');
  mkdirSync(folder, { recursive: true });
  for (const file of files) copyFileSync(join(dir, 'media', file), join(folder, file));
  const tsx =
    'export default function Cut() {\n  return <stage camera={[0.3,0,0,0.3,40,40]}>\n    <scene id="cut" name="Cut" active width={' +
    width +
    '} height={' +
    height +
    '} fill="black">\n' +
    clips.join('\n') +
    '\n    </scene>\n  </stage>\n}\n';
  writeFileSync(join(folder, 'index.tsx'), tsx, { flag: 'wx' });
  return folder;
}
