import { randomUUID } from 'node:crypto';
import bcrypt from 'bcryptjs';
import { PrismaClient } from '@prisma/client';

// Demo data for ROMS final. Safe to run more than once (upserts by unique keys).
// Staff accounts and the default PIN 123456 are the demo accounts listed in the old README;
// change the PINs from the manager screen before any real use.
const prisma = new PrismaClient();

const DEMO_PIN = '123456';

const vnToday = (offsetDays = 0) => {
  const d = new Date(Date.now() + 7 * 3600_000 + offsetDays * 86_400_000);
  return d.toISOString().slice(0, 10);
};

const img = (id: string) => `https://images.unsplash.com/photo-${id}?w=500`;

const CATEGORIES = [
  { name: 'Khai Vị & Ăn Vặt', description: 'Món khai vị và ăn vặt thanh đạm kích thích vị giác', displayOrder: 1 },
  { name: 'Món Chính & Cơm Mì', description: 'Món chính chuẩn vị thơm ngon đậm đà', displayOrder: 2 },
  { name: 'Lẩu & Nướng', description: 'Các món lẩu và nướng hấp dẫn cho gia đình và bạn bè', displayOrder: 3 },
  { name: 'Đồ Uống & Tráng Miệng', description: 'Nước giải khát, trà hoa quả và đồ uống đóng chai', displayOrder: 4 },
];

// Same list as the old WaiterServiceImpl.seedDefaultMenuData(); SKU, cost price and station added
// because the final schema requires them (bottled drinks are served by waiters, not cooked).
type SeedItem = { sku: string; cat: number; name: string; description: string; price: number; image: string; station?: 'KITCHEN' | 'WAITER'; tag?: string };
const ITEMS: SeedItem[] = [
  { sku: 'KV-001', cat: 0, name: 'Gỏi Cuốn Tôm Thịt', description: 'Tôm tươi, thịt ba chỉ kèm rau sống chấm tương đậu', price: 45000, image: img('1544025162-d76694265947') },
  { sku: 'KV-002', cat: 0, name: 'Nem Rán Truyền Thống', description: 'Nem rán giòn rụm bên ngoài, nhân thịt mộc nhĩ đậm đà', price: 55000, image: img('1541518763669-27fef04b14ea') },
  { sku: 'KV-003', cat: 0, name: 'Khoai Tây Chiên Bơ Tỏi', description: 'Khoai tây giòn rụm lắc bơ tỏi thơm lừng', price: 35000, image: img('1573080496219-bb080dd4f877') },
  { sku: 'MC-001', cat: 1, name: 'Phở Bò Tái Nạm Hà Nội', description: 'Bánh phở mềm mượt, bò tái nạm tươi nước dùng hầm xương 12h', price: 55000, image: img('1582878826629-29b7ad1cdc43'), tag: 'BEST_SELLER' },
  { sku: 'MC-002', cat: 1, name: 'Cơm Tấm Sườn Bì Chả', description: 'Sườn nướng than hoa thơm lừng, bì dai giòn và chả trứng béo ngậy', price: 55000, image: img('1544025162-d76694265947') },
  { sku: 'MC-003', cat: 1, name: 'Bún Chả Nướng Than Hoa', description: 'Chả viên và thịt ba chỉ nướng than hoa ăn kèm bún và nước mắm chua ngọt', price: 50000, image: img('1559847844-5315695dadae') },
  { sku: 'MC-004', cat: 1, name: 'Cơm Chiên Hải Sản', description: 'Cơm chiên hạt giòn kết hợp tôm, mực tươi và trứng vàng óng', price: 75000, image: img('1603133872878-684f208fb84b') },
  { sku: 'MC-005', cat: 1, name: 'Bò Bít Tết Sốt Tiêu Đen', description: 'Thịt thăn bò mềm mọng dùng kèm khoai tây và sốt tiêu đen đậm đà', price: 145000, image: img('1544025162-d76694265947') },
  { sku: 'LN-001', cat: 2, name: 'Lẩu Thái Hải Sản Chua Cay', description: 'Nước lẩu tom yum chua cay đậm đà kèm tôm, mực, bò và nấm tươi', price: 195000, image: img('1547592180-85f173990554') },
  { sku: 'LN-002', cat: 2, name: 'Bò Nướng Tảng Sốt Phô Mai', description: 'Thịt bò tảng nướng xèo xèo nhúng sốt phô mai béo ngậy', price: 185000, image: img('1558030006-450675393462') },
  { sku: 'DU-001', cat: 3, name: 'Trà Đào Cam Sả Tươi', description: 'Trà thanh mát kết hợp đào giòn mọng nước và sả thơm', price: 32000, image: img('1513558161293-cdaf765ed2fd') },
  { sku: 'DU-002', cat: 3, name: 'Trà Tắc Khổng Lồ', description: 'Trà tắc chua ngọt sảng khoái giải nhiệt ngày hè', price: 20000, image: img('1556881286-fc6915169721') },
  { sku: 'DU-003', cat: 3, name: 'Cà Phê Muối Đặc Biệt', description: 'Cà phê pha phin truyền thống phủ lớp kem muối béo mặn', price: 28000, image: img('1514432324607-a09d9b4aefdd') },
  { sku: 'DU-004', cat: 3, name: 'Trà Ô Long TEA+ Chai 455ml', description: 'Trà ô long đóng chai ướp lạnh sảng khoái', price: 15000, image: img('1622483767028-3f66f32aef97'), station: 'WAITER' },
  { sku: 'DU-005', cat: 3, name: 'Bia Tiger Crystal Lon 330ml', description: 'Bia Tiger bạc mát lạnh sảng khoái', price: 25000, image: img('1608270116664-5085ef158e23'), station: 'WAITER' },
];

const ZONES = [
  { zoneCode: 'ZONE_1', name: 'Tầng 1', description: 'Khu vực sảnh chính tầng trệt', displayOrder: 1 },
  { zoneCode: 'ZONE_2', name: 'Tầng 2', description: 'Khu vực tầng lầu thoáng mát', displayOrder: 2 },
  { zoneCode: 'VIP', name: 'Phòng VIP', description: 'Phòng riêng cho nhóm và tiếp khách', displayOrder: 3 },
];

const TABLES: { tableNumber: string; zone: string; capacity: number }[] = [
  ...Array.from({ length: 6 }, (_, i) => ({ tableNumber: `T1-${String(i + 1).padStart(2, '0')}`, zone: 'ZONE_1', capacity: i < 4 ? 4 : 6 })),
  ...Array.from({ length: 4 }, (_, i) => ({ tableNumber: `T2-${String(i + 1).padStart(2, '0')}`, zone: 'ZONE_2', capacity: i < 2 ? 2 : 4 })),
  { tableNumber: 'VIP-01', zone: 'VIP', capacity: 10 },
  { tableNumber: 'VIP-02', zone: 'VIP', capacity: 12 },
];

const STAFF = [
  { username: 'MGR-001', fullName: 'Dương Trong', role: 'MANAGER', email: 'manager@example.com' },
  { username: 'EMP-001', fullName: 'Phạm Minh Đức', role: 'WAITER' },
  { username: 'KDS-001', fullName: 'Ngô Viết Bảo Huy', role: 'KITCHEN' },
  { username: 'CSH-001', fullName: 'Đỗ Võ Thanh Trung', role: 'CASHIER' },
];

async function main() {
  const categoryIds: number[] = [];
  for (const c of CATEGORIES) {
    const saved = await prisma.category.upsert({ where: { name: c.name }, update: {}, create: { ...c, isActive: true } });
    categoryIds.push(saved.id);
  }

  for (const [i, it] of ITEMS.entries()) {
    await prisma.menuItem.upsert({
      where: { sku: it.sku },
      update: {},
      create: {
        sku: it.sku,
        categoryId: categoryIds[it.cat],
        name: it.name,
        description: it.description,
        price: it.price,
        costPrice: Math.round((it.price * 0.4) / 1000) * 1000,
        station: it.station ?? 'KITCHEN',
        tag: it.tag ?? null,
        imageUrl: it.image,
        isAvailable: true,
        displayOrder: i + 1,
        isActive: true,
      },
    });
  }

  for (const z of ZONES) await prisma.zone.upsert({ where: { zoneCode: z.zoneCode }, update: {}, create: { ...z, isActive: true } });

  for (const t of TABLES) {
    await prisma.restaurantTable.upsert({
      where: { tableNumber: t.tableNumber },
      update: {},
      create: { ...t, name: t.tableNumber, status: 'AVAILABLE', qrToken: `qr-${t.tableNumber.toLowerCase()}-${randomUUID().slice(0, 8)}`, isActive: true },
    });
  }

  const pinHash = await bcrypt.hash(DEMO_PIN, 10);
  for (const s of STAFF) {
    const staff = await prisma.staff.upsert({
      where: { username: s.username },
      update: {},
      create: { username: s.username, fullName: s.fullName, role: s.role, email: s.email ?? null, pinCode: pinHash, isActive: true },
    });
    // Non-manager staff can only sign in during an assigned shift, so give everyone both shifts for a week.
    if (s.role === 'MANAGER') continue;
    for (let d = -1; d <= 7; d++) {
      for (const shiftType of ['MORNING', 'EVENING']) {
        const workDate = vnToday(d);
        await prisma.staffSchedule.upsert({
          where: { staffId_workDate_shiftType: { staffId: staff.id, workDate, shiftType } },
          update: {},
          create: { staffId: staff.id, workDate, shiftType },
        });
      }
    }
  }

  if ((await prisma.restaurantProfile.count()) === 0) {
    await prisma.restaurantProfile.create({
      data: {
        name: 'Nhà hàng ROMS',
        brandName: 'ROMS',
        tagline: 'Gọi món tại bàn bằng mã QR',
        address: '123 Đường Demo, Quận 1, TP. Hồ Chí Minh',
        phone: '0900000000',
        wifiName: 'ROMS-Guest',
        wifiPassword: 'demo-wifi',
        footerMessage: 'Cảm ơn quý khách, hẹn gặp lại!',
        bankAccountName: 'ROMS DEMO',
        bankAccountNumber: '0000000000',
        bankName: 'MBBank',
        bankBin: '970422',
      },
    });
  }

  console.log(`[seed] ${ITEMS.length} món, ${TABLES.length} bàn, ${STAFF.length} nhân viên (PIN demo ${DEMO_PIN}).`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
