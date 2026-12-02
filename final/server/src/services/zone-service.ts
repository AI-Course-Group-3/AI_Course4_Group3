import type { Zone } from '@prisma/client';
import { prisma } from '../lib/prisma';
import { AppError, NotFoundError, conflict } from '../lib/errors';
import type { CreateZoneInput, UpdateZoneInput } from '../schemas/zone';

// Port of ZoneServiceImpl.
export async function toZoneResponse(zone: Zone) {
  const tableCount = await prisma.restaurantTable.count({ where: { zone: zone.zoneCode, isActive: true } });
  const availableTables = await prisma.restaurantTable.count({ where: { zone: zone.zoneCode, isActive: true, status: 'AVAILABLE' } });
  return {
    id: zone.id,
    zoneCode: zone.zoneCode,
    name: zone.name,
    zoneName: zone.name,
    description: zone.description,
    displayOrder: zone.displayOrder,
    tableCount,
    totalTables: tableCount,
    availableTables,
    isActive: zone.isActive,
    createdAt: zone.createdAt,
    updatedAt: zone.updatedAt,
  };
}

export async function getAllZones() {
  const zones = await prisma.zone.findMany({ where: { isActive: true }, orderBy: { displayOrder: 'asc' } });
  return Promise.all(zones.map(toZoneResponse));
}

async function findZoneOr404(id: number) {
  const zone = await prisma.zone.findUnique({ where: { id } });
  if (!zone) throw new NotFoundError(`Khu vực không tồn tại với ID: ${id}`);
  return zone;
}

export async function getZoneById(id: number) {
  return toZoneResponse(await findZoneOr404(id));
}

export async function createZone(input: CreateZoneInput) {
  const zoneCode = input.zoneCode.trim().toUpperCase();
  if (await prisma.zone.findUnique({ where: { zoneCode } })) throw conflict(`Mã khu vực '${zoneCode}' đã tồn tại trong hệ thống!`);
  let displayOrder = input.displayOrder ?? 0;
  if (displayOrder === 0) displayOrder = (await prisma.zone.count()) + 1;
  const zone = await prisma.zone.create({
    data: { zoneCode, name: input.name.trim(), description: input.description != null ? input.description.trim() : null, displayOrder, isActive: true },
  });
  return toZoneResponse(zone);
}

export async function updateZone(id: number, input: UpdateZoneInput) {
  await findZoneOr404(id);
  const zone = await prisma.zone.update({
    where: { id },
    data: {
      name: input.name.trim(),
      ...(input.description != null ? { description: input.description.trim() } : {}),
      ...(input.displayOrder != null ? { displayOrder: input.displayOrder } : {}),
    },
  });
  return toZoneResponse(zone);
}

export async function deleteZone(id: number) {
  const zone = await findZoneOr404(id);
  const activeTables = await prisma.restaurantTable.count({ where: { zone: zone.zoneCode, isActive: true } });
  if (activeTables > 0) {
    throw new AppError(
      `Không thể xóa khu vực '${zone.name}' vì đang có ${activeTables} bàn ăn đang hoạt động. Vui lòng chuyển các bàn sang khu vực khác hoặc xóa bàn trước khi xóa khu vực!`,
      400,
    );
  }
  await prisma.$transaction([
    prisma.restaurantTable.updateMany({ where: { zone: zone.zoneCode }, data: { zone: 'DELETED_ZONE' } }),
    prisma.zone.delete({ where: { id } }),
  ]);
}

/** zoneCode -> display name map (falls back to the code). */
export async function zoneNameMap(): Promise<Map<string, string>> {
  const zones = await prisma.zone.findMany();
  return new Map(zones.map((z) => [z.zoneCode, z.name]));
}
