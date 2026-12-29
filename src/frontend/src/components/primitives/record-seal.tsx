/**
 * Deterministic record seal — a rosette drawn from the bytes of a record hash.
 * Pure SVG, no runtime dependencies. The seal identifies a record; it does not
 * certify its signer or its truth.
 */

function rosettePaths(hash: string, strands: number, rings: number): string[] {
  const bytes = (hash.match(/../g) ?? []).map((pair) => parseInt(pair, 16));
  if (bytes.length === 0) return [];
  const at = (i: number) => bytes[i % bytes.length];
  const paths: string[] = [];
  for (let ring = 0; ring < rings; ring++) {
    const petals = 7 + (at(ring) % 17);
    const amp = 3 + (at(ring + 8) % 8);
    const radius = 54 - ring * (44 / rings);
    for (let s = 0; s < strands; s++) {
      const phase = at(ring + 16) / 40 + (s * 2 * Math.PI) / strands;
      let d = '';
      for (let i = 0; i <= 360; i++) {
        const t = (i * Math.PI) / 180;
        const r = radius + amp * Math.sin(petals * t + phase) - 1.5;
        d += `${i ? 'L' : 'M'}${(r * Math.cos(t)).toFixed(2)} ${(r * Math.sin(t)).toFixed(2)}`;
      }
      paths.push(`${d}Z`);
    }
  }
  return paths;
}

export function RecordSeal({
  hash,
  strands = 5,
  rings = 4,
  className,
  title,
}: {
  hash: string;
  strands?: number;
  rings?: number;
  className?: string;
  title?: string;
}) {
  const paths = rosettePaths(hash, strands, rings);
  return (
    <svg
      className={className}
      viewBox="-60 -60 120 120"
      role="img"
      aria-label={title ?? 'Record seal'}
    >
      {paths.map((d, i) => (
        <path key={i} pathLength={1} d={d} />
      ))}
    </svg>
  );
}
