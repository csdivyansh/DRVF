import { createApp } from '../server/src/app.js';
import { seedDatabase } from '../server/src/data/seed.js';

seedDatabase();

export default createApp();
