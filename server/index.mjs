import { createServer } from 'node:http';
import { MongoClient } from 'mongodb';
import express from 'express';
import next from 'next';
import { createApi } from './api.mjs';

const dev = process.argv.includes('--dev');
process.env.NODE_ENV = dev ? 'development' : 'production';
const hostname = process.env.CHAT_HOST || '127.0.0.1';
const port = Number(process.env.CHAT_PORT || 3000);
const database = new MongoClient(process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017', {
  serverSelectionTimeoutMS: 5000,
});

try {
  await database.connect();
  const api = await createApi(database.db(process.env.MONGODB_DATABASE || 'internal_chat'));
  const app = express();
  app.disable('x-powered-by');
  const server = createServer(app);
  const frontend = next({ dev, hostname, port, httpServer: server });
  await frontend.prepare();
  const render = frontend.getRequestHandler();

  app.use('/api', api);
  app.use((req, res) => render(req, res));
  server.on('error', (error) => {
    console.error('Internal Chat could not listen:', error.message);
    process.exit(1);
  });
  server.listen(port, hostname, () => {
    console.log(
      `Internal Chat listening on http://${hostname === '0.0.0.0' ? 'localhost' : hostname}:${port}`,
    );
  });
} catch (error) {
  console.error('Internal Chat could not start:', error.message);
  await database.close();
  process.exitCode = 1;
}
