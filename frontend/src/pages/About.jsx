import { site } from '../config/site.js';
import { useTitle } from '../lib/useTitle.js';
import './About.css';

export default function About() {
  useTitle('About us');
  const { shortName } = site;
  return (
    <article className="abt">
      <img
        className="abt-banner"
        src="/media/w1-440c5be1-c2f3-41c7-9d2c-2760b651c771.webp"
        alt="Man in a white fitted long-sleeve top curling a dumbbell"
        width="1600"
        height="1993"
      />
      <section className="abt-text">
        <h1>{shortName}</h1>
        <p>
          {shortName} was born from a simple idea: to create the best version of the basics. We wanted to strip away
          everything unnecessary and focus purely on what makes a garment timeless: its fit, its feel, and its form.
        </p>
        <p>
          The vision started with a question: <i>What if the everyday essentials were made like luxury pieces?</i> That
          thought led us to craft a collection that blends premium quality with everyday usability. {shortName} Essentials
          represents the foundation of our design philosophy — effortless, essential, and enduring.
        </p>
        <p>
          Every piece was designed with purpose, just refined silhouettes made to elevate the basics. This is not fast
          fashion; it’s slow perfection.
        </p>
      </section>
      <img
        className="abt-banner"
        src="/media/6.webp"
        alt="Forklift moving past tall shelves of boxes in a warehouse"
        width="736"
        height="1104"
        loading="lazy"
      />
      <section className="abt-text">
        <h2>THE PURPOSE</h2>
        <p>
          {shortName} was never meant to be just another collection; it’s a benchmark. A standard for how the essentials
          should feel, look, and last. Every piece exists to elevate the ordinary, making even the simplest fit feel
          deliberate and refined.
        </p>
        <p>
          This is the foundation of {shortName}: a study of balance between design and discipline. For those who believe
          perfection isn’t achieved by adding more, but by removing what’s unnecessary until only the best remains.
        </p>
        <p>
          {shortName} isn’t seasonal, it’s enduring. Made for every day, but built to outlast trends. A quiet statement for
          those who understand that simplicity, when mastered, becomes the ultimate luxury.
        </p>
      </section>
      <section className="abt-biz">
        <h2>BUSINESS INFORMATION</h2>
        <p><strong>Legal Name:</strong> {site.legalName}</p>
        <p><strong>Trade Name:</strong> {site.name}</p>
        {site.address && (
          <p className="abt-address"><strong>Registered Address:</strong><br />{site.address}</p>
        )}
      </section>
    </article>
  );
}
