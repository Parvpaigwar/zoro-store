import { useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { api, assetUrl, formatPrice } from '../lib/api.js';
import { useFetch } from '../lib/useFetch.js';
import { useTitle } from '../lib/useTitle.js';
import { useCart } from '../context/CartContext.jsx';
import { site } from '../config/site.js';
import Gallery from '../components/pdp/Gallery.jsx';
import SizeGuideSheet from '../components/pdp/SizeGuideSheet.jsx';
import NotifySheet from '../components/pdp/NotifySheet.jsx';
import Assurances from '../components/pdp/Assurances.jsx';
import InfoSheets from '../components/pdp/InfoSheets.jsx';
import VideoStrip from '../components/pdp/VideoStrip.jsx';
import StickyBar from '../components/pdp/StickyBar.jsx';
import Related from '../components/pdp/Related.jsx';
import Reviews from '../components/Reviews.jsx';
import NotFound from './NotFound.jsx';
import './ProductPage.css';

const formatRupees = (n) => `₹${Number(n).toLocaleString('en-IN')}`;

export default function ProductPage() {
  const { slug } = useParams();
  const { data: product, error, loading } = useFetch(() => api.product(slug), [slug]);
  useTitle(product?.name);

  if (loading) return <div className="pdp-loading" role="status" aria-label="Loading product" />;
  if (error?.status === 404) return <NotFound />;
  if (error) return <p className="pdp-error">{error.message}. Please refresh the page.</p>;
  return <Product key={product._id} product={product} />;
}

function PackOptions({ options, current }) {
  return (
    <nav className="pdp-packs" aria-label="Pack size">
      {options.map((o) => (
        <Link key={o.slug} to={`/products/${o.slug}`} className="pdp-pack" aria-current={o.slug === current ? 'page' : undefined}>
          <span className="pdp-pack-unit">{o.unitLabel}</span>
          <img src={assetUrl(o.image)} alt="" />
          <span className="pdp-pack-info">
            <b>{o.label}</b>
            <span>{formatRupees(o.price)}</span>
          </span>
        </Link>
      ))}
    </nav>
  );
}

function Product({ product }) {
  const { add } = useCart();
  const addRef = useRef(null);
  const sizes = product.sizes || [];
  const [size, setSize] = useState((sizes.find((s) => s.stock > 0) || sizes[0])?.size);
  const [sheet, setSheet] = useState(null); // 'guide' | 'notify'
  const stock = sizes.find((s) => s.size === size)?.stock ?? 0;
  const { packOptions, swatchImages, sizeGuide, rating } = product;
  const priceLine = [formatRupees(product.price), product.packLabel].filter(Boolean).join(' · ');
  const hasGuide = sizeGuide?.rows?.length > 0;
  const [fit, ...fitRest] = (sizeGuide?.fitNote || '').split(' · ');

  return (
    <>
      <div className="pdp">
        <Gallery product={product} />
        <div className="pdp-info">
          <p className="pdp-badge">{!product.inStock ? 'Sold Out' : product.preorder ? 'Available for Preorder' : 'Delivery Included on Prepaid Orders'}</p>
          {product.tagline && <p className="pdp-tagline">{product.tagline}</p>}
          <div className="pdp-title-row">
            <h1>{product.name}</h1>
            {rating?.count > 0 && (
              <a className="pdp-rating" href="#reviews" aria-label={`${rating.shared ? 'ZORO store rated' : 'Rated'} ${rating.average.toFixed(1)} out of 5 from ${rating.count} reviews`}>
                {rating.shared && <small>Store</small>}
                <span aria-hidden="true">★</span>
                <b>{rating.average.toFixed(1)}</b>
                <i />
                {rating.count}
              </a>
            )}
          </div>
          <p className="pdp-price">
            {product.compareAtPrice > product.price && <del>{formatPrice(product.compareAtPrice)}</del>}
            {formatPrice(product.price)}
            {product.unitNote && <small>({product.unitNote})</small>}
            {product.preorder && product.inStock && <small>(PREORDER ONLY)</small>}
          </p>
          <p className="pdp-offer">Delivery included on prepaid · COD +Rs.&nbsp;150</p>

          {packOptions?.length > 0 ? (
            <PackOptions options={packOptions} current={product.slug} />
          ) : (
            <div className="pdp-colour">
              <p>
                <b>{product.packLabel || product.color}</b>
                {product.packLabel && <span>{product.color}</span>}
              </p>
              <div className="pdp-swatches">
                {swatchImages?.map((src) => (
                  <img key={src} src={assetUrl(src)} alt="" />
                ))}
              </div>
            </div>
          )}

          <div className="pdp-fit">
            {fit && (
              <p>
                <u>{fit}</u>
                {fitRest.length > 0 && ` · ${fitRest.join(' · ')}`}
              </p>
            )}
            {hasGuide && (
              <button type="button" aria-haspopup="dialog" onClick={() => setSheet('guide')}>
                <img src="/media/ruler.svg" alt="" />
                <span>size guide</span>
              </button>
            )}
          </div>

          <fieldset className="pdp-sizes">
            <legend>Size: {size}</legend>
            {sizes.map((s) => (
              <label key={s.size} className={s.stock > 0 ? undefined : 'is-out'}>
                <input type="radio" name="size" value={s.size} checked={s.size === size} onChange={() => setSize(s.size)} />
                <span>{s.size}</span>
                {s.stock < 1 && <span className="sr-only"> (sold out)</span>}
              </label>
            ))}
          </fieldset>

          <button type="button" className="pdp-add" ref={addRef} disabled={stock < 1} onClick={() => add(product, size)}>
            <span className="pdp-add-d">{stock < 1 ? 'Out of stock' : 'Add to cart'}</span>
            <span className="pdp-add-m">Add to bag</span>
          </button>
          {stock < 1 && (
            <button type="button" className="pdp-notify" aria-haspopup="dialog" onClick={() => setSheet('notify')}>
              Notify me when available
            </button>
          )}

          <Assurances />
          <InfoSheets product={product} />
        </div>
      </div>

      <VideoStrip videos={product.videos} heading={`See How ${site.shortName} Fits`} price={priceLine} />
      <div className="pdp-reviews">
        <Reviews product={product} />
      </div>
      <Related slug={product.slug} />
      <StickyBar
        product={product}
        size={size}
        stock={stock}
        onSize={setSize}
        onAdd={(qty) => add(product, size, qty)}
        onNotify={() => setSheet('notify')}
        watch={addRef}
      />
      {sheet === 'guide' && <SizeGuideSheet guide={sizeGuide} onClose={() => setSheet(null)} />}
      {sheet === 'notify' && <NotifySheet product={product} size={size} onClose={() => setSheet(null)} />}
    </>
  );
}
