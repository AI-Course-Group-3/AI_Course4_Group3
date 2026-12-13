export interface CategoryLink {
  id: string;
  name: string;
  count: number;
}

/** Horizontal category chips that jump to each menu section; scrolls inside itself on narrow screens. */
export default function CategoryNav({ categories }: { categories: CategoryLink[] }) {
  if (categories.length < 2) return null;
  return (
    <nav aria-label="Menu categories" className="sticky top-0 z-10 -mx-lg bg-neutral-50 px-lg py-sm">
      <ul className="m-0 flex list-none gap-sm overflow-x-auto p-0">
        {categories.map((category) => (
          <li key={category.id} className="shrink-0">
            <a
              href={`#${category.id}`}
              className="inline-flex min-h-touch items-center rounded-full border border-neutral-200 bg-white px-lg text-small font-semibold text-neutral-700 no-underline hover:border-primary hover:text-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
            >
              {category.name}
              <span className="ml-xs text-neutral-500">({category.count})</span>
            </a>
          </li>
        ))}
      </ul>
    </nav>
  );
}
