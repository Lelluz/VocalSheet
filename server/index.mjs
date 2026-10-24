import { isIP } from 'node:net';
import { createAppServer } from './http-server.mjs';

const host = process.env.VOCALSHEET_HOST || '127.0.0.1';
const port = Number(process.env.PORT || 3000);
if (!isIP(host) || !Number.isInteger(port) || port < 1 || port > 65535) {
  throw new Error('Configura VOCALSHEET_HOST con un indirizzo IP e PORT con una porta da 1 a 65535.');
}
const app = createAppServer();
app.server.listen(port, host, () => console.log(`VocalSheet: http://${isIP(host) === 6 ? `[${host}]` : host}:${port}`));
for (const signal of ['SIGINT', 'SIGTERM']) process.once(signal, () => {
  app.close().then(() => process.exit(0), () => {
    console.error('Arresto non completato entro il limite. Verificare lo stato al riavvio.');
    process.exit(1);
  });
});
