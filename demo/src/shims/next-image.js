import { jsx } from './jsx-runtime.js';

const FILL = { position: 'absolute', inset: 0, width: '100%', height: '100%' };

export default function Image({ src, fill, style, quality, priority, placeholder, ...props }) {
  void quality; void placeholder;
  return jsx('img', { decoding: 'async', ...props, ...(priority && { loading: 'eager' }), src: src.src ?? src, style: fill ? { ...FILL, ...style } : style });
}
