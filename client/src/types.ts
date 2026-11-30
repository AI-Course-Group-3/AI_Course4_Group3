export interface MenuItem {
  id: number;
  name: string;
  description: string | null;
  price: number;
  isAvailable: boolean;
  categoryId: number | null;
  category: { id: number; name: string } | null;
}

export interface MenuItemInput {
  name: string;
  description: string | null;
  price: number;
  isAvailable: boolean;
}
