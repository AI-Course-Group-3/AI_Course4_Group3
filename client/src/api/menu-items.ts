import type { MenuItem, MenuItemInput } from '../types';

export async function request<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    ...init,
    headers: { 'Content-Type': 'application/json', ...init?.headers },
  });
  if (res.status === 204) return undefined as T;

  const body = await res.json().catch(() => null);
  if (!res.ok) {
    throw new Error(body?.error ?? `Request failed (${res.status})`);
  }
  return body as T;
}

export const listMenuItems = () => request<MenuItem[]>('/api/menu-items');

export const createMenuItem = (input: MenuItemInput) =>
  request<MenuItem>('/api/menu-items', { method: 'POST', body: JSON.stringify(input) });

export const updateMenuItem = (id: number, input: MenuItemInput) =>
  request<MenuItem>(`/api/menu-items/${id}`, { method: 'PUT', body: JSON.stringify(input) });

export const deleteMenuItem = (id: number) =>
  request<void>(`/api/menu-items/${id}`, { method: 'DELETE' });
