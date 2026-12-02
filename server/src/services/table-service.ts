import { prisma } from '../lib/prisma';
import { HttpError } from '../lib/http-error';

export async function getTableByNumber(number: number) {
  const table = await prisma.diningTable.findUnique({ where: { number } });
  if (!table) throw new HttpError(404, `Table ${number} not found`);
  return table;
}
