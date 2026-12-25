import { createInterface } from 'node:readline';

/** Pide una contraseña sin mostrarla. Las pruebas la dan en BACKUP_PASSWORD. */
export async function askPassword(question) {
  if (process.env.BACKUP_PASSWORD) return process.env.BACKUP_PASSWORD;
  const { stdin, stdout } = process;
  if (!stdin.isTTY) throw new Error('hay que abrirlo en una ventana de comandos para escribir la contraseña.');
  stdout.write(question);
  const reader = createInterface({ input: stdin, output: stdout, terminal: true });
  reader._writeToOutput = () => {}; // Lo que se escribe no se ve.
  return new Promise((resolve, reject) => {
    let answered = false;
    reader.on('close', () => { if (!answered) reject(new Error('cancelado.')); });
    reader.question('', (answer) => { answered = true; reader.close(); stdout.write('\n'); resolve(answer); });
  });
}
