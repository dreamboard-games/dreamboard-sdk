import { useId, useLayoutEffect, useRef } from "react";
import { faceValues, projectDie } from "./die-geometry";
import { DiePips } from "./die-pips";

type Roll = {
  from: number;
  direction: number;
  axisY: number;
  duration: number;
  delay: number;
};

export function DieSolid({
  sides,
  value,
  tactile,
  roll,
}: {
  sides: number;
  value: number | string;
  tactile: boolean;
  roll?: Roll;
}) {
  const id = useId();
  const svg = useRef<SVGSVGElement>(null);
  const result = roll && typeof value === "number" ? value : 1;
  const {
    from = result,
    direction = 1,
    axisY = 0,
    duration = 0,
    delay = 0,
  } = roll ?? {};
  const values = faceValues(sides, from, result, direction);
  const launch = values.indexOf(from);
  const initial = projectDie(
    sides,
    launch,
    direction,
    axisY,
    roll ? 0 : 1,
    tactile,
  );
  // Only the moving SVG needs per-frame updates. Reuse its paths and glyphs
  // without triggering a React render or reading layout during the throw.
  useLayoutEffect(() => {
    if (!duration) return;
    const root = svg.current!;
    const outline = root.querySelector("clipPath path")!;
    const rim = root.querySelector(".db-die-body")!;
    const faces = Array.from(
      root.querySelectorAll(".db-die-face"),
      (group) => ({
        group,
        plane: group.firstElementChild!,
        mark: group.lastElementChild!,
      }),
    );
    const hop = root
      .parentElement!.getAnimations?.()
      .find((a) => "animationName" in a && a.animationName === "db-die-arc");
    const start = performance.now();
    let frame: number;
    let lastTime = 0;
    function tick(now: number) {
      const age =
        typeof hop?.currentTime === "number" ? hop.currentTime : now - start;
      const t = Math.max(0, Math.min(1, (age - delay) / duration));
      if (t < 1) frame = requestAnimationFrame(tick);
      if (t === lastTime) return;
      lastTime = t;
      const next = projectDie(sides, launch, direction, axisY, t, tactile);
      outline.setAttribute("d", next.path);
      rim.setAttribute("d", next.path);
      next.faces.forEach((face, i) => {
        const { group, plane, mark } = faces[i];
        const display = face ? "inline" : "none";
        if (group.getAttribute("display") !== display)
          group.setAttribute("display", display);
        if (!face) return;
        plane.setAttribute("d", face.path);
        plane.setAttribute("opacity", face.shade.toFixed(3));
        mark.setAttribute("transform", face.matrix);
        mark.setAttribute("opacity", face.labelOpacity.toFixed(3));
      });
    }
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [duration, delay, sides, launch, direction, axisY, tactile]);
  return (
    <svg
      ref={svg}
      viewBox="-24 -24 48 48"
      aria-hidden="true"
      className={`db-die-svg db-die-solid${roll ? " db-die-cube" : ""}`}
      data-die-shape={`d${sides}`}
    >
      <defs>
        <clipPath id={id}>
          <path d={initial.path} />
        </clipPath>
        <radialGradient id={id + "-finish"} cx=".38" cy=".31" r=".51">
          <stop stopColor="white" stopOpacity={tactile ? 0.6 : 0.16} />
          <stop offset=".5" stopColor="white" stopOpacity="0" />
          <stop
            offset="1"
            stopColor={tactile ? "#916231" : "#193444"}
            stopOpacity={tactile ? 0.23 : 0.095}
          />
        </radialGradient>
      </defs>
      <g transform={`scale(${initial.size})`}>
        <path d={initial.path} className="db-die-body" />
        <g clipPath={`url(#${id})`}>
          <rect
            x="-40"
            y="-40"
            width="80"
            height="80"
            fill={`url(#${id}-finish)`}
          />
          {values.map((v, i) => {
            const plane = initial.faces[i];
            if (!roll && !plane) return null;
            return (
              <g
                className="db-die-face"
                key={i}
                display={plane ? "inline" : "none"}
              >
                <path
                  d={plane?.path}
                  opacity={plane?.shade}
                  fill={tactile ? "#704319" : "#0b2033"}
                />
                {(roll || i === 0) && (
                  <g transform={plane?.matrix} opacity={plane?.labelOpacity}>
                    {sides === 6 ? (
                      <DiePips value={v} tactile={tactile} />
                    ) : (
                      <text className="db-die-text" textAnchor="middle" y="5.3">
                        {roll ? v : value}
                      </text>
                    )}
                  </g>
                )}
              </g>
            );
          })}
        </g>
      </g>
    </svg>
  );
}
