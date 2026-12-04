import { env } from './config/env.js';
import { createApp } from './app.js';
import { db } from './data/store.js';
import { seedDatabase } from './data/seed.js';

const started = performance.now();
seedDatabase();
console.log(
  `🌱 Seeded demo workspace in ${Math.round(performance.now() - started)}ms — ` +
    `${db.dataSources.length} sources, ${db.rules.length} rules, ${db.jobs.length} jobs, ` +
    `${db.executions.length} executions, ${db.runs.length} runs, ${db.issues.length} issues`,
);

const server = createApp().listen(env.PORT, () => {
  console.log(`🚀 DRVF API listening on http://localhost:${env.PORT}/api`);
});

const shutdown = () => server.close(() => process.exit(0));
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
