import { useTitle } from '../lib/useTitle.js';
import './Lookbook.css';

const LOOKS = [
  ['beige1', 'Man in a beige hoodie carrying a brown leather bag'],
  ['black2', 'Man in a black hoodie and white trousers'],
  ['1offwhite', 'Man in an off-white hoodie, blue jeans and sunglasses'],
  ['grey3', 'Man in a grey hoodie and dark jeans, seen from behind'],
  ['blackhenleyprofileportrait', 'Man in a black fitted henley, seen from the side'],
];

export default function Lookbook() {
  useTitle('Lookbook');
  return (
    <section className="lkb">
      <h1 className="sr-only">Lookbook</h1>
      {LOOKS.map(([name, alt], i) => (
        <img key={name} src={`/media/${name}.webp`} alt={alt} loading={i ? 'lazy' : 'eager'} />
      ))}
    </section>
  );
}
