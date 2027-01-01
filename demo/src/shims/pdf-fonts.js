// Las letras de los PDF se descargan solo al hacer uno.
import bold from '../../../app/fonts/barlow-700.ttf?url';
import text from '../../../app/fonts/barlow-400.ttf?url';
import title from '../../../app/fonts/barlow-condensed-800.ttf?url';

const FONTS = { text, bold, title };
export const readFont = async (name) => new Uint8Array(await (await fetch(FONTS[name])).arrayBuffer());
