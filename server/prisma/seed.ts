import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

async function main() {
  const categories = ['Khai vị', 'Món chính', 'Đồ uống', 'Tráng miệng'];
  for (const name of categories) {
    await prisma.category.upsert({ where: { name }, update: {}, create: { name } });
  }

  for (let number = 1; number <= 10; number++) {
    await prisma.diningTable.upsert({ where: { number }, update: {}, create: { number } });
  }

  if ((await prisma.menuItem.count()) > 0) return;

  const byName = Object.fromEntries((await prisma.category.findMany()).map((c) => [c.name, c.id]));
  await prisma.menuItem.createMany({
    data: [
      { name: 'Gỏi cuốn tôm thịt', price: 45000, categoryId: byName['Khai vị'] },
      { name: 'Cơm gà xối mỡ', price: 55000, categoryId: byName['Món chính'] },
      { name: 'Bún bò Huế', price: 60000, categoryId: byName['Món chính'] },
      { name: 'Trà đào cam sả', price: 35000, categoryId: byName['Đồ uống'] },
      { name: 'Chè khúc bạch', price: 30000, categoryId: byName['Tráng miệng'] },
    ],
  });
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
