import { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Drawer } from '../components/CartDrawer.jsx';
import ProductCard from '../components/ProductCard.jsx';
import { api } from '../lib/api.js';
import { useFetch } from '../lib/useFetch.js';
import { useTitle } from '../lib/useTitle.js';
import './Search.css';

const SORTS = {
  relevance: { label: 'Relevance' },
  'price-asc': { label: 'Price, low to high', compare: (a, b) => a.price - b.price },
  'price-desc': { label: 'Price, high to low', compare: (a, b) => b.price - a.price },
};
const COLUMNS = [3, 4, 5, 6];

function SearchForm({ initial, onSearch }) {
  const [value, setValue] = useState(initial);
  const submit = (e) => {
    e.preventDefault();
    if (value.trim()) onSearch(value.trim());
  };
  return (
    <form className="srch-form" role="search" onSubmit={submit}>
      <input
        type="search"
        value={value}
        onChange={(e) => setValue(e.target.value)}
        placeholder="Search"
        aria-label="Search products"
      />
      <button type="submit">Search</button>
    </form>
  );
}

function SortSelect({ value, onChange }) {
  return (
    <select value={value} onChange={(e) => onChange(e.target.value)} aria-label="Sort by">
      {Object.entries(SORTS).map(([key, { label }]) => (
        <option key={key} value={key}>
          {label}
        </option>
      ))}
    </select>
  );
}

export default function Search() {
  const [params, setParams] = useSearchParams();
  const q = (params.get('q') || '').trim();
  const { data, error, loading } = useFetch(() => (q ? api.products({ q }) : Promise.resolve([])), [q]);
  const [sort, setSort] = useState('relevance');
  const [columns, setColumns] = useState(4);
  const [filterOpen, setFilterOpen] = useState(false);
  const [sizes, setSizes] = useState([]);
  const [inStock, setInStock] = useState(false);
  useTitle(q ? `Search: ${q}` : 'Search');

  const found = data || [];
  const allSizes = [...new Set(found.flatMap((p) => p.sizes.map((s) => s.size)))];
  // A size left ticked from an earlier search is ignored when these results do not offer it.
  const activeSizes = sizes.filter((s) => allSizes.includes(s));
  const shown = found.filter(
    (p) =>
      (!inStock || p.inStock) &&
      (!activeSizes.length || p.sizes.some((s) => activeSizes.includes(s.size) && (!inStock || s.stock > 0)))
  );
  const { compare } = SORTS[sort];
  if (compare) shown.sort(compare);

  const toggleSize = (size) =>
    setSizes((prev) => (prev.includes(size) ? prev.filter((s) => s !== size) : [...prev, size]));
  const clearFilters = () => {
    setSizes([]);
    setInStock(false);
  };

  let heading = 'Search Our Site';
  if (q && loading) heading = `Searching for “${q}”`;
  else if (q && error) heading = 'Search is unavailable';
  else if (q) heading = `${found.length} Search ${found.length === 1 ? 'Result' : 'Results'} for: “${q}”`;

  return (
    <>
      <header className="srch-banner">
        <h1 aria-live="polite">{heading}</h1>
      </header>
      <div className="srch-wrap">
        {error && <p className="srch-empty">Something went wrong. Please try your search again.</p>}
        {!loading && !found.length && (
          <>
            {q && !error && <p className="srch-empty">No products matched. Try another word, such as tee or tank.</p>}
            <SearchForm key={q} initial={q} onSearch={(next) => setParams({ q: next })} />
          </>
        )}
        {found.length > 0 && (
          <>
            <div className="srch-bar">
              <button type="button" className="srch-filter" onClick={() => setFilterOpen(true)}>
                <svg viewBox="0 0 14 14" fill="none" stroke="currentColor" strokeWidth="1.2" aria-hidden="true">
                  <path d="M.6 1h12.8v2L9 7.5v3.5L5 13V7.5L.6 3z" strokeLinejoin="round" />
                </svg>
                Filter
              </button>
              <div className="srch-tools">
                <div className="srch-columns" role="group" aria-label="Products per row">
                  {COLUMNS.map((n) => (
                    <button
                      key={n}
                      type="button"
                      aria-pressed={columns === n}
                      aria-label={`${n} per row`}
                      onClick={() => setColumns(n)}
                    >
                      <span style={{ width: n * 6 - 1 }} />
                    </button>
                  ))}
                </div>
                <SortSelect value={sort} onChange={setSort} />
              </div>
            </div>
            {shown.length ? (
              <div className="srch-grid" style={{ '--srch-columns': columns }}>
                {shown.map((p) => (
                  <ProductCard key={p._id} product={p} />
                ))}
              </div>
            ) : (
              <p className="srch-empty">
                No products match these filters.{' '}
                <button type="button" onClick={clearFilters}>
                  Clear filters
                </button>
              </p>
            )}
          </>
        )}
      </div>
      <Drawer open={filterOpen} onClose={() => setFilterOpen(false)} label="Filter" header={<h2>Filter</h2>}>
        <div className="cd-body srch-filters">
          <fieldset>
            <legend>Availability</legend>
            <label>
              <input type="checkbox" checked={inStock} onChange={(e) => setInStock(e.target.checked)} /> In stock
            </label>
          </fieldset>
          {allSizes.length > 0 && (
            <fieldset>
              <legend>Size</legend>
              {allSizes.map((size) => (
                <label key={size}>
                  <input type="checkbox" checked={sizes.includes(size)} onChange={() => toggleSize(size)} /> {size}
                </label>
              ))}
            </fieldset>
          )}
        </div>
        <div className="srch-apply">
          <button type="button" className="btn-pill btn-pill--ghost" onClick={clearFilters}>
            Clear
          </button>
          <button type="button" className="btn-pill" onClick={() => setFilterOpen(false)}>
            Show {shown.length}
          </button>
        </div>
      </Drawer>
    </>
  );
}
