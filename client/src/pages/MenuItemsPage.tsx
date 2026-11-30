import { useEffect, useState, type FormEvent } from 'react';
import { createMenuItem, deleteMenuItem, listMenuItems, updateMenuItem } from '../api/menu-items';
import type { MenuItem } from '../types';

const formatPrice = (price: number) => `${price.toLocaleString('vi-VN')} ₫`;

export default function MenuItemsPage() {
  const [items, setItems] = useState<MenuItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [editingId, setEditingId] = useState<number | null>(null);
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [price, setPrice] = useState('');
  const [isAvailable, setIsAvailable] = useState(true);

  async function reload() {
    try {
      setItems(await listMenuItems());
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void reload();
  }, []);

  function resetForm() {
    setEditingId(null);
    setName('');
    setDescription('');
    setPrice('');
    setIsAvailable(true);
  }

  function startEdit(item: MenuItem) {
    setEditingId(item.id);
    setName(item.name);
    setDescription(item.description ?? '');
    setPrice(String(item.price));
    setIsAvailable(item.isAvailable);
    setError('');
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    const trimmedName = name.trim();
    const priceNumber = Number(price);

    if (!trimmedName) return setError('Name is required');
    if (!Number.isInteger(priceNumber) || priceNumber <= 0) {
      return setError('Price must be greater than 0');
    }

    const input = {
      name: trimmedName,
      description: description.trim() || null,
      price: priceNumber,
      isAvailable,
    };
    try {
      if (editingId === null) await createMenuItem(input);
      else await updateMenuItem(editingId, input);
      setError('');
      resetForm();
      await reload();
    } catch (err) {
      setError((err as Error).message);
    }
  }

  async function handleDelete(item: MenuItem) {
    if (!window.confirm(`Delete "${item.name}"?`)) return;
    try {
      await deleteMenuItem(item.id);
      if (editingId === item.id) resetForm();
      setError('');
      await reload();
    } catch (err) {
      setError((err as Error).message);
    }
  }

  return (
    <section>
      <form className="card" onSubmit={handleSubmit} noValidate>
        <h2>{editingId === null ? 'New menu item' : `Edit item #${editingId}`}</h2>
        <label>
          Name
          <input value={name} onChange={(e) => setName(e.target.value)} />
        </label>
        <label>
          Description
          <input value={description} onChange={(e) => setDescription(e.target.value)} />
        </label>
        <label>
          Price (VND)
          <input
            type="number"
            min="1"
            step="1"
            value={price}
            onChange={(e) => setPrice(e.target.value)}
          />
        </label>
        <label className="inline">
          <input
            type="checkbox"
            checked={isAvailable}
            onChange={(e) => setIsAvailable(e.target.checked)}
          />
          Available
        </label>
        {error && (
          <p role="alert" className="error">
            {error}
          </p>
        )}
        <div className="actions">
          <button type="submit">{editingId === null ? 'Create' : 'Save'}</button>
          {editingId !== null && (
            <button type="button" onClick={resetForm}>
              Cancel
            </button>
          )}
        </div>
      </form>

      {loading ? (
        <p>Loading…</p>
      ) : items.length === 0 ? (
        <p>No menu items yet.</p>
      ) : (
        <ul className="list">
          {items.map((item) => (
            <li key={item.id} className="card">
              <div>
                <strong>{item.name}</strong> – {formatPrice(item.price)}
                {!item.isAvailable && <span className="badge">Sold out</span>}
                {item.category && <span className="muted"> · {item.category.name}</span>}
                {item.description && <div className="muted">{item.description}</div>}
              </div>
              <div className="actions">
                <button type="button" onClick={() => startEdit(item)}>
                  Edit
                </button>
                <button type="button" onClick={() => handleDelete(item)}>
                  Delete
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
