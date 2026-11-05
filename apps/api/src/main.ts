import { config } from 'dotenv';
import { createApp } from './app';
config({ path: ['.env', '../../.env'], quiet: true });
createApp()
  .then((app) => app.listen(Number(process.env.API_PORT || 4000), '127.0.0.1'))
  .catch(() => {
    console.error('API startup failed: check configuration and database');
    process.exitCode = 1;
  });
