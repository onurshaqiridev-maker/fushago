// One shared connection to the SQLite database (backend/prisma/dev.db).
require('./config'); // loads .env first, so DATABASE_URL is known
const { PrismaClient } = require('@prisma/client');

const prisma = new PrismaClient();

module.exports = prisma;
