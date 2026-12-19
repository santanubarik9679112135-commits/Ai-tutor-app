import dotenv from 'dotenv';
import { fileURLToPath } from 'node:url';
import express from 'express';
import cors from 'cors';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { apiRouter } from './routes/api.js';

// Load this app's .env (GEMINI_API_KEY) so the folder is standalone.
dotenv.config({ path: fileURLToPath(new URL('../../.env', import.meta.url)) });

const app = express();
app.use(cors());
app.use(express.json({ limit: '1mb' }));
app.use('/api', apiRouter);

const clientDist = fileURLToPath(new URL('../../client/dist/', import.meta.url));
if (existsSync(clientDist)) {
  app.use(express.static(clientDist));
  app.get('*', (req, res, next) => {
    if (req.path.startsWith('/api')) {
      next();
      return;
    }
    res.sendFile(join(clientDist, 'index.html'));
  });
}

const port = Number(process.env.RENDER ? process.env.PORT || 10000 : process.env.BESTIE_PORT || 3100);
app.listen(port, () => {
  console.log(`Smart AI Tutor server listening on http://localhost:${port}`);
});
