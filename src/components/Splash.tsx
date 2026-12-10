import { useEffect, useState } from 'react';

/**
 * Loading screen: an original horse-and-rider silhouette (drawn for this project, not a Texas Tech logo or mascot artwork).
 * It gallops in place until the 3D campus has rendered, then fades out.
 */
export function RiderArt({ size = 180, ink = '#17130f', cape = 'var(--scarlet, #cc0000)', still = false }: {
  size?: number; ink?: string; cape?: string; still?: boolean;
}) {
  // the still version (header, buttons) drops the ground shadow and crops tight around the horse
  return (
    <svg className={`rider-art ${still ? 'still' : ''}`} width={size} height={size * (still ? 0.7 : 0.72)}
      viewBox={still ? '14 12 172 120' : '0 0 220 160'} aria-hidden focusable="false">
      <g className="rider-bob">
        {/* tail */}
        <path d="M60 76 C46 68 30 72 18 90 C32 84 42 86 56 88 Z" fill={ink} />
        {/* legs: thick upper leg, thin lower leg, each swinging from its hip */}
        <g fill="none" stroke={ink} strokeLinecap="round" strokeLinejoin="round">
          {([
            ['leg-a', '138,86', '150,104', '170,108'],
            ['leg-b', '128,88', '136,112', '130,128'],
            ['leg-a', '70,84', '54,106', '34,112'],
            ['leg-b', '82,88', '85,112', '97,124'],
          ] as const).map(([cls, hip, knee, hoof], i) => (
            <g key={i} className={cls} style={{ transformOrigin: `${hip.replace(',', 'px ')}px` }}>
              <polyline points={`${hip} ${knee}`} strokeWidth="11" />
              <polyline points={`${knee} ${hoof}`} strokeWidth="6" />
            </g>
          ))}
        </g>
        {/* body, neck, head, ear */}
        <ellipse cx="100" cy="80" rx="45" ry="19" transform="rotate(-4 100 80)" fill={ink} />
        <path d="M118 66 C130 52 137 42 145 34 L161 41 C157 56 154 72 148 88 Z" fill={ink} />
        <path d="M145 34 C138 40 132 48 126 58 L122 52 C128 44 136 36 143 31 Z" fill={ink} />
        <path d="M145 37 C149 30 158 28 163 32 L180 50 C183 55 178 59 172 57 L155 49 Z" fill={ink} />
        <path d="M150 33 L153 22 L157 32 Z" fill={ink} />
        {/* cape */}
        <path className="cape" d="M117 38 C96 28 70 28 46 40 C60 44 64 50 58 60 C76 54 92 58 106 62 Z" fill={cape} />
        {/* rider */}
        <g fill="none" stroke={ink} strokeLinecap="round" strokeLinejoin="round">
          <line x1="103" y1="64" x2="117" y2="40" strokeWidth="14" />
          <polyline points="104,66 118,76 113,90" strokeWidth="7" />
          <polyline points="114,46 128,55 142,50" strokeWidth="5" />
        </g>
        <circle cx="121" cy="30" r="7" fill={ink} />
        <ellipse cx="121" cy="24.5" rx="12.5" ry="2.6" fill={ink} />
        <rect x="115" y="15" width="12" height="9" rx="2" fill={ink} />
      </g>
      {!still && <ellipse className="rider-shadow" cx="104" cy="146" rx="70" ry="5" fill={ink} opacity=".12" />}
    </svg>
  );
}

/** Fades out once the campus has rendered, or after 8 s at most so a slow device is never stuck behind it. */
export function Splash({ done }: { done: boolean }) {
  const [late, setLate] = useState(false);
  useEffect(() => { const t = setTimeout(() => setLate(true), 8000); return () => clearTimeout(t); }, []);
  const gone = done || late;
  return (
    <div className={`splash ${gone ? 'gone' : ''}`} role="status" aria-hidden={gone}>
      <RiderArt />
      <span className="splash-msg">Saddling up the 3D campus…</span>
      <div className="splash-mark">
        <Wordmark />
        <small>Texas Tech · Lubbock, TX</small>
      </div>
    </div>
  );
}

/** "RED RAIDER 3D" set in black with a scarlet 3D, used on the loading screen. */
export function Wordmark() {
  return <span className="wordmark">RED RAIDER<em>3D</em></span>;
}
