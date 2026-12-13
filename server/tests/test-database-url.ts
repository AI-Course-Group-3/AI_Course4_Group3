// Relative to server/prisma/schema.prisma, so the file is server/prisma/test.db.
// Not a secret, so it lives in code instead of a .env file.
export const TEST_DATABASE_URL = 'file:./test.db';
