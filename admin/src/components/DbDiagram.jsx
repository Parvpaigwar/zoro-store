import { useMemo, useState } from 'react';

const WIDTH = 250;
const GAP_X = 110;
const GAP_Y = 28;
const HEAD = 36;
const ROW = 24;

/** Places each table one column to the right of the tables it links to; tables with no links go last. */
function layout(tables) {
  const byName = Object.fromEntries(tables.map((t) => [t.name, t]));
  const links = tables.flatMap((t) => t.columns.filter((c) => c.references).map((c) => ({ from: t.name, column: c.name, to: c.references.table, toColumn: c.references.column })));
  const depth = (name, seen = []) =>
    Math.max(0, ...byName[name].columns.filter((c) => c.references && c.references.table !== name && !seen.includes(c.references.table)).map((c) => 1 + depth(c.references.table, [...seen, name])));
  const linked = new Set(links.flatMap((l) => [l.from, l.to]));
  const last = Math.max(-1, ...[...linked].map((name) => depth(name))) + 1;
  const bottoms = [];
  const boxes = {};
  tables.forEach((t) => {
    const col = linked.has(t.name) ? depth(t.name) : last;
    const y = bottoms[col] || 0;
    const height = HEAD + t.columns.length * ROW;
    boxes[t.name] = { x: col * (WIDTH + GAP_X), y, height };
    bottoms[col] = y + height + GAP_Y;
  });
  const rowY = (name, column) => boxes[name].y + HEAD + (byName[name].columns.findIndex((c) => c.name === column) + 0.5) * ROW;
  const lines = links.map((l) => {
    const [x1, y1, x2, y2] = [boxes[l.from].x, rowY(l.from, l.column), boxes[l.to].x + WIDTH, rowY(l.to, l.toColumn)];
    return { ...l, path: `M${x1} ${y1} C${x1 - 55} ${y1} ${x2 + 55} ${y2} ${x2} ${y2}`, x1, y1, x2, y2 };
  });
  return { boxes, lines, width: Math.max(...Object.values(boxes).map((b) => b.x)) + WIDTH, height: Math.max(...Object.values(boxes).map((b) => b.y + b.height)) };
}

export default function DbDiagram({ tables, onOpen }) {
  const { boxes, lines, width, height } = useMemo(() => layout(tables), [tables]);
  const [active, setActive] = useState(null);
  const lit = (l) => active && (l.from === active || l.to === active);
  return (
    <>
      <p className="muted small">Each line joins a linking column (FK) to the row it points to. Point at a table to see its links, click it to open it.</p>
      <div className="card db-scroll db-diagram">
        <div style={{ position: 'relative', width, height }}>
          <svg width={width} height={height} aria-hidden="true">
            {lines.map((l) => (
              <g key={`${l.from}.${l.column}`} className={lit(l) ? 'is-lit' : ''}>
                <path d={l.path} />
                <circle cx={l.x1} cy={l.y1} r="3.5" />
                <circle cx={l.x2} cy={l.y2} r="3.5" />
              </g>
            ))}
          </svg>
          {tables.map((t) => (
            <button
              key={t.name}
              className="db-box"
              style={{ left: boxes[t.name].x, top: boxes[t.name].y, width: WIDTH, height: boxes[t.name].height }}
              onClick={() => onOpen(t.name)}
              onMouseEnter={() => setActive(t.name)}
              onMouseLeave={() => setActive(null)}
              onFocus={() => setActive(t.name)}
              onBlur={() => setActive(null)}
            >
              <span className="db-box-head"><strong>{t.name}</strong><span>{t.rows}</span></span>
              {t.columns.map((c) => (
                <span key={c.name} className="db-box-row">
                  <span>{c.primary && <b className="db-key">PK</b>}{c.references && <b className="db-key">FK</b>}{c.name}</span>
                  <span className="muted">{c.type.replace(' with time zone', 'tz').replace('double precision', 'float')}</span>
                </span>
              ))}
            </button>
          ))}
        </div>
      </div>
    </>
  );
}
