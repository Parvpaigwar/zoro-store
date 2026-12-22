import { api } from '../../lib/api.js';
import { useFetch } from '../../lib/useFetch.js';
import ProductCard from '../ProductCard.jsx';
import './Related.css';

export default function Related({ slug }) {
  const { data } = useFetch(() => api.collection('all'), []);
  const products = data?.products?.filter((p) => p.slug !== slug).sort((a, b) => b.inStock - a.inStock) ?? [];
  if (!products.length) return null;

  return (
    <section className="pdpr" aria-labelledby="pdpr-title">
      <h2 id="pdpr-title">Bundle Up &amp; Save More</h2>
      <div className="pdpr-grid">
        {products.map((p) => (
          <ProductCard key={p._id} product={p} />
        ))}
      </div>
    </section>
  );
}
