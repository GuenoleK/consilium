import { useState } from "react";
import "./BrandMark.scss";

const seat = "M-5.85-11.16A8.7 8.7 0 1 1 5.85-11.16A12.6 12.6 0 0 0-5.85-11.16Z";
const angles = [0, 72, 144, 216, 288];

/** The five seats greet in turn when the pointer comes over the logo. A greeting that has begun always ends. */
export function BrandMark() {
  const [greeting, setGreeting] = useState(false);

  return <span className={`brand-mark${greeting ? " brand-mark--greeting" : ""}`}>
    <svg className="brand-mark__crest" viewBox="-27 -28 54 54" aria-hidden="true" onPointerEnter={(event) => { if (event.pointerType === "mouse") setGreeting(true); }}>
      {angles.map((angle, index) => <g key={angle} transform={`rotate(${angle})`}>
        <path d={seat} style={{ animationDelay: `${index * 85}ms` }} onAnimationEnd={index === angles.length - 1 ? () => setGreeting(false) : undefined} />
      </g>)}
    </svg>
    <strong>Consilium</strong>
  </span>;
}
