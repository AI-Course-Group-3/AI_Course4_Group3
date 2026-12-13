import { prisma } from '../lib/prisma';

// Port of RestaurantOperationalHealthIndicator: live counts of tables, sessions and dishes in the kitchen.
export async function getOperationalHealth() {
  try {
    const [totalTables, occupiedTables, availableTables, activeDiningSessions, cookingDishesInKitchen] = await Promise.all([
      prisma.restaurantTable.count({ where: { isActive: true } }),
      prisma.restaurantTable.count({ where: { isActive: true, status: 'OCCUPIED' } }),
      prisma.restaurantTable.count({ where: { isActive: true, status: 'AVAILABLE' } }),
      prisma.diningSession.count({ where: { status: 'ACTIVE' } }),
      prisma.orderItem.count({ where: { status: { in: ['PENDING', 'COOKING'] } } }),
    ]);
    return {
      status: 'UP' as const,
      details: {
        operationalStatus: 'RESTAURANT_ONLINE',
        totalTables,
        occupiedTables,
        availableTables,
        activeDiningSessions,
        cookingDishesInKitchen,
        healthCheckTime: new Date().toISOString(),
      },
    };
  } catch (err) {
    console.error('Lỗi khi kiểm tra chỉ số sức khỏe vận hành nhà hàng:', err instanceof Error ? err.message : err);
    return { status: 'DOWN' as const, details: { error: 'Không thể kết nối CSDL hoặc kiểm tra sức khỏe hệ thống' } };
  }
}
