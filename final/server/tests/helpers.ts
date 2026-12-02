import request from 'supertest';
import { createApp } from '../src/app';
import { generateStaffToken } from '../src/lib/jwt';

export const app = createApp();
export const api = () => request(app);

// Non-manager logins depend on the shift clock, so tests sign tokens directly for those roles.
export const bearer = (username: string) => ({ Authorization: `Bearer ${generateStaffToken(username)}` });
export const MANAGER = 'MGR-001';
export const WAITER = 'EMP-001';
export const KITCHEN = 'KDS-001';
export const CASHIER = 'CSH-001';
