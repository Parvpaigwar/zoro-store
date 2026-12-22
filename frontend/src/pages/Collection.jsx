import { Link, useParams } from 'react-router-dom';
import ProductCard from '../components/ProductCard.jsx';
import { api } from '../lib/api.js';
import { useFetch } from '../lib/useFetch.js';
import { useTitle } from '../lib/useTitle.js';
import './Collection.css';

export default function Collection() {
  const { handle } = useParams();
  const { data, error, loading } = useFetch(() => api.collection(handle), [handle]);
  const notFound = error?.status === 404;
  useTitle(data?.title || (notFound ? 'Collection not found' : 'Products'));

  if (error) {
    return (
      <div className="col-status" role="alert">
        <h1>{notFound ? 'Collection not found' : 'Something went wrong'}</h1>
        <p>
          {notFound
            ? 'This collection does not exist or is no longer available.'
            : 'We could not load this collection. Please refresh the page.'}
        </p>
        {notFound && (
          <Link className="btn-pill" to="/collections/all">
            Shop all products
          </Link>
        )}
      </div>
    );
  }

  return (
    <>
      <div className="col-banner" aria-hidden="true">
        <span>Products</span>
      </div>
      <section className="col-body" aria-busy={loading}>
        <header className="col-head">
          <h1 className="col-title">{data ? data.title : <span className="sr-only">Loading products</span>}</h1>
          {data?.description && <p className="col-desc">{data.description}</p>}
        </header>
        {data?.products.length === 0 ? (
          <p className="pc-message">
            No products in this collection yet. <Link to="/collections/all">Shop all products</Link>
          </p>
        ) : (
          <div className="pc-grid">
            {loading
              ? Array.from({ length: 8 }, (_, i) => <div className="pc-skeleton" key={i} />)
              : data.products.map((p) => <ProductCard key={p._id} product={p} />)}
          </div>
        )}
      </section>
    </>
  );
}
