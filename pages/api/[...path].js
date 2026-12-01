import express from 'express';
import { MongoClient } from 'mongodb';
import { createApi, SetupError } from '../../server/api.mjs';

export const config = { api: { bodyParser: false, externalResolver: true } };

let application;

async function connect() {
  const uri = process.env.MONGODB_URI;
  if (!uri) throw new SetupError('Set MONGODB_URI for this deployment to connect to MongoDB.');
  const client = new MongoClient(uri, { maxPoolSize: 10, serverSelectionTimeoutMS: 5000 });
  try {
    await client.connect();
    const api = await createApi(client.db(process.env.MONGODB_DATABASE || 'internal_chat'), { hosted: true });
    const app = express();
    app.disable('x-powered-by');
    app.use('/api', api);
    return app;
  } catch (error) {
    await client.close();
    throw error;
  }
}

export default async function hostedApi(req, res) {
  let app;
  try {
    application ??= connect().catch((error) => {
      application = undefined;
      throw error;
    });
    app = await application;
  } catch (error) {
    console.error(
      'Internal Chat initialization failed:',
      error instanceof SetupError ? error.message : error.name,
    );
    res.setHeader('Cache-Control', 'no-store');
    return res.status(503).json({
      error:
        error instanceof SetupError
          ? error.message
          : 'Could not connect to MongoDB. Check the deployment configuration.',
    });
  }

  if (res.destroyed || res.writableEnded) return;
  await new Promise((resolve) => {
    const done = () => {
      res.off('finish', done);
      res.off('close', done);
      resolve();
    };
    res.once('finish', done);
    res.once('close', done);
    app(req, res);
  });
}
