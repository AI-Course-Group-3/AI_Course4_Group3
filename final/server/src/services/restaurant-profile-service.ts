import type { RestaurantProfile } from '@prisma/client';
import { prisma } from '../lib/prisma';
import { env } from '../lib/env';
import * as realtime from '../realtime/realtime-service';
import type { UpdateProfileInput } from '../schemas/restaurant-profile';

// Port of RestaurantProfileServiceImpl. Bank defaults come from .env (PAYOS_*), never from code.
async function getOrInit(): Promise<RestaurantProfile> {
  const existing = await prisma.restaurantProfile.findFirst({ orderBy: { id: 'asc' } });
  if (existing) return existing;
  return prisma.restaurantProfile.create({
    data: {
      name: 'HỆ THỐNG NHÀ HÀNG & QUÁN ĂN ROMS',
      brandName: 'ROMS Dining & POS',
      tagline: 'Phục vụ tận tâm • Món ngon chuẩn vị • Vận hành thông minh',
      address: 'Số 123 Đường Ẩm Thực, Quận 1, TP. Hồ Chí Minh',
      phone: '0901.234.567',
      taxCode: '0318999999',
      wifiName: 'ROMS-GUEST',
      wifiPassword: 'roms-welcome',
      footerMessage: 'Cảm ơn Quý khách & Hẹn gặp lại!',
      logoUrl: '',
      bankAccountName: env.PAYOS_ACCOUNT_NAME,
      bankAccountNumber: env.PAYOS_ACCOUNT_NUMBER,
      bankName: env.PAYOS_BANK_NAME,
      bankBin: env.PAYOS_BANK_BIN,
    },
  });
}

const toResponse = (p: RestaurantProfile) => ({
  id: p.id,
  name: p.name,
  brandName: p.brandName,
  tagline: p.tagline,
  address: p.address,
  phone: p.phone,
  taxCode: p.taxCode,
  wifiName: p.wifiName,
  wifiPassword: p.wifiPassword,
  footerMessage: p.footerMessage,
  logoUrl: p.logoUrl,
  bankAccountName: p.bankAccountName,
  bankAccountNumber: p.bankAccountNumber,
  bankName: p.bankName,
  bankBin: p.bankBin,
  updatedAt: p.updatedAt,
});

export async function getProfile() {
  return toResponse(await getOrInit());
}

export async function getProfileEntity() {
  return getOrInit();
}

export async function updateProfile(input: UpdateProfileInput) {
  const profile = await getOrInit();
  const keepIfBlank = (v: string | null | undefined, old: string | null) => (v != null && v.trim() !== '' ? v : old);
  const saved = await prisma.restaurantProfile.update({
    where: { id: profile.id },
    data: {
      name: input.name,
      brandName: input.brandName,
      tagline: input.tagline ?? null,
      address: input.address,
      phone: input.phone,
      taxCode: input.taxCode ?? null,
      wifiName: input.wifiName ?? null,
      wifiPassword: input.wifiPassword ?? null,
      footerMessage: input.footerMessage ?? null,
      logoUrl: input.logoUrl ?? null,
      bankAccountNumber: keepIfBlank(input.bankAccountNumber, profile.bankAccountNumber),
      bankAccountName: keepIfBlank(input.bankAccountName, profile.bankAccountName),
      bankName: keepIfBlank(input.bankName, profile.bankName),
      bankBin: keepIfBlank(input.bankBin, profile.bankBin),
    },
  });
  const response = toResponse(saved);
  realtime.publish('/topic/restaurant-profile', {
    type: 'RESTAURANT_PROFILE_UPDATE',
    payload: response,
    note: `Cập nhật thông tin nhà hàng: ${response.brandName}`,
  });
  return response;
}
