// Solo lo que usa lib/photos.ts, hecho con el lienzo del navegador.
import { Buffer } from 'buffer';

const SIGNATURES = [['jpeg', [0xff, 0xd8, 0xff]], ['png', [0x89, 0x50, 0x4e, 0x47]], ['webp', [0x52, 0x49, 0x46, 0x46]]];
const blobOf = (canvas, type, quality) => new Promise((resolve) => { canvas.toBlob(resolve, type, quality); });

class Photo {
  constructor(data, { limitInputPixels = Infinity } = {}) { Object.assign(this, { data, limitInputPixels }); }
  decode() { return (this.decoded ??= createImageBitmap(new Blob([this.data]), { imageOrientation: 'from-image' })); }
  async metadata() {
    const format = SIGNATURES.find(([, start]) => start.every((byte, i) => this.data[i] === byte))?.[0];
    const { width, height } = await this.decode();
    if (width * height > this.limitInputPixels) throw new Error('Demasiado grande');
    return { format, width, height, autoOrient: { width, height } };
  }
  autoOrient() { return this; }
  clone() { return Object.assign(new Photo(this.data), { decoded: this.decode() }); }
  resize({ width, height }) { Object.assign(this, { width, height }); return this; }
  extract(area) { this.area = area; return this; }
  webp({ quality }) { this.quality = quality / 100; return this; }
  jpeg({ quality }) { this.type = 'image/jpeg'; return this.webp({ quality }); }
  async toBuffer() {
    const image = await this.decode();
    const width = this.width ?? image.width;
    const height = this.height ?? Math.round(image.height * width / image.width);
    const area = this.area ?? { left: 0, top: 0, width, height };
    const canvas = Object.assign(document.createElement('canvas'), { width: area.width, height: area.height });
    const context = canvas.getContext('2d');
    context.imageSmoothingQuality = 'high';
    context.drawImage(image, -area.left, -area.top, width, height);
    const type = this.type ?? 'image/webp';
    let blob = await blobOf(canvas, type, this.quality);
    if (blob?.type !== type) blob = await blobOf(canvas, 'image/jpeg', this.quality); // Safari no escribe WebP.
    return Buffer.from(await blob.arrayBuffer());
  }
}
export default (data, options) => new Photo(data, options);
