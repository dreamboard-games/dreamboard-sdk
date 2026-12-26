import { useControlPreview } from "./action-preview";
import { useTableMessages } from "../table-locale";
import type { RuntimeBoardTarget } from "@dreamboard-games/sdk";
import { useGame, useDropArea } from "../runtime";
import {
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type ReactNode,
  type ComponentProps,
} from "react";
import type {
  BoardFeature,
  BoardDropTarget,
  IdOf,
} from "@dreamboard-games/sdk";
type Layout<G> = ReturnType<BoardFeature<G>["board"]["getLayout"]>;
type Space<G = unknown> = ReturnType<Layout<G>["getSpaces"]>[number];
type Tile<G = unknown> = ReturnType<Layout<G>["getTiles"]>[number];
type Edge<G = unknown> = ReturnType<Layout<G>["getEdges"]>[number];
type Vertex<G = unknown> = ReturnType<Layout<G>["getVertices"]>[number];
type DropTarget = BoardDropTarget<unknown>;
type Route<T> = T extends {
  interactionKey: unknown;
  cardInputKey: unknown;
  inputKey: unknown;
}
  ? Pick<T, "interactionKey" | "cardInputKey" | "inputKey">
  : never;
export interface BoardTargetsProps<G = unknown> {
  boardId: IdOf<G, "boardId">;
  hexSize?: number;
  dropRoute?: Route<BoardDropTarget<G>>;
  label?: string;
  className?: string;
  renderTile?(tile: Tile<G>): ReactNode;
  tileProps?(tile: Tile<G>): ComponentProps<"path">;
  targetLabel?(target: Space<G> | Edge<G> | Vertex<G>): string;
  renderSpace?(space: Space<G>): ReactNode;
  renderEdge?(edge: Edge<G>): ReactNode;
  renderVertex?(vertex: Vertex<G>): ReactNode;
  spaceProps?(space: Space<G>): ComponentProps<"polygon">;
  edgeProps?(edge: Edge<G>): ComponentProps<"line">;
  vertexProps?(vertex: Vertex<G>): ComponentProps<"circle">;
}
/** Canonical geometry with native keyboard controls over spaces, edges and vertices. */
export function BoardTargets({
  boardId,
  hexSize = 50,
  dropRoute,
  label: labelProp,
  className = "",
  renderTile,
  tileProps,
  targetLabel,
  renderSpace,
  renderEdge,
  renderVertex,
  spaceProps,
  edgeProps,
  vertexProps,
}: BoardTargetsProps) {
  const text = useTableMessages();
  const label = labelProp === undefined ? text.board : labelProp;
  const board = useGame((game) => game.boards.find(boardId));
  // Board destinations only; games without card-only interactions have no others.
  const dropTargets = useGame((game) => game.drag.getDropTargets()).filter(
    (target): target is DropTarget => "valueKind" in target,
  );
  const origin = useId();
  const preview = useControlPreview(boardId);
  const interactions = useGame((game) => game.interactions);
  const viewport = useGame((game) => game.viewport);
  const surface = useRef<SVGSVGElement>(null);
  const [screenScale, setScreenScale] = useState(1);
  useEffect(() => {
    const node = surface.current;
    if (!node) return;
    const measure = () => {
      const matrix = node.getScreenCTM();
      if (matrix) setScreenScale(Math.hypot(matrix.a, matrix.b));
    };
    const observer = new ResizeObserver(measure);
    observer.observe(node);
    measure();
    return () => observer.disconnect();
  }, [board]);
  const pointer = viewport.getProps();
  const { onWheel } = pointer;
  function boardPoint(node: SVGSVGElement, clientX: number, clientY: number) {
    const point = node.createSVGPoint();
    point.x = clientX;
    point.y = clientY;
    return point.matrixTransform(node.getScreenCTM()!.inverse());
  }
  function svgViewportSurface(node: SVGSVGElement) {
    return {
      setPointerCapture: (id: number) => node.setPointerCapture(id),
      hasPointerCapture: (id: number) => node.hasPointerCapture(id),
      releasePointerCapture: (id: number) => node.releasePointerCapture(id),
      getBoundingClientRect: () => ({
        left: 0,
        top: 0,
        width: node.viewBox.baseVal.width,
        height: node.viewBox.baseVal.height,
      }),
    };
  }
  function pointerEvent(event: React.PointerEvent<SVGSVGElement>) {
    const point = boardPoint(event.currentTarget, event.clientX, event.clientY);
    return {
      pointerId: event.pointerId,
      button: event.button,
      clientX: point.x,
      clientY: point.y,
      timeStamp: event.timeStamp,
      currentTarget: svgViewportSurface(event.currentTarget),
      preventDefault: () => event.preventDefault(),
    };
  }
  useEffect(() => {
    const node = surface.current;
    if (!node) return;
    const wheel = (event: WheelEvent) => {
      const point = boardPoint(node, event.clientX, event.clientY);
      onWheel({
        clientX: point.x,
        clientY: point.y,
        deltaY: event.deltaY,
        deltaMode: event.deltaMode,
        currentTarget: svgViewportSurface(node),
        preventDefault: () => event.preventDefault(),
      });
    };
    node.addEventListener("wheel", wheel, { passive: false });
    return () => node.removeEventListener("wheel", wheel);
  }, [onWheel, board]);
  const layout = useMemo(() => board?.getLayout({ hexSize }), [board, hexSize]);
  const transform = viewport.getTransform();
  const hitSizes = useMemo(() => {
    const selectable = layout
      ? [...layout.getEdges(), ...layout.getVertices()].filter((target) =>
          target.getIsSelectable(),
        )
      : [];
    const pixels = screenScale * transform.scale;
    return new Map(
      selectable.map((target) => {
        const nearest = Math.min(
          ...selectable
            .filter((other) => other !== target)
            .map(
              (other) =>
                Math.hypot(
                  other.center.x - target.center.x,
                  other.center.y - target.center.y,
                ) * pixels,
            ),
        );
        return [target, Math.max(24, Math.min(44, nearest - 4)) / pixels];
      }),
    );
  }, [layout, screenScale, transform.scale]);
  if (!board || !layout) return null;
  const box = layout.viewBox;
  function hitSize(target: Edge | Vertex) {
    return hitSizes.get(target) ?? 24 / (screenScale * transform.scale);
  }
  function dropTarget(kind: "space" | "edge" | "vertex", id: string) {
    const matches = dropTargets.filter(
      (target) =>
        matchesTarget(target, kind, boardId, id) &&
        (!dropRoute ||
          (target.interactionKey === dropRoute.interactionKey &&
            target.cardInputKey === dropRoute.cardInputKey &&
            target.inputKey === dropRoute.inputKey)),
    );
    // An ambiguous visual destination must be bound to an explicit route.
    return matches.length === 1 ? matches[0] : null;
  }
  function control(
    kind: "space" | "edge" | "vertex",
    target: Space | Edge | Vertex,
    label: string,
  ) {
    // SVG groups do not accept the native button type.
    // eslint-disable-next-line @typescript-eslint/no-unused-vars -- Strip the native button type before spreading props on an SVG group.
    const { disabled, type: _type, onClick, ...data } = target.getTargetProps();
    const key = data["data-interaction"];
    const id = `${origin}-${kind}-${target.id}`;
    const pending = preview.active?.origin === id;
    function choose() {
      const action = typeof key === "string" && interactions.find(key);
      if (action) preview.track(action.id, id, onClick);
      else onClick();
    }
    return {
      ...data,
      role: "button",
      style: {
        pointerEvents: disabled ? ("none" as const) : ("auto" as const),
      },
      tabIndex: disabled ? -1 : 0,
      "aria-disabled": disabled,
      "aria-busy": pending || undefined,
      "data-pending-target": pending || undefined,
      "aria-pressed": target.getIsSelected(),
      "aria-label": targetLabel?.(target) ?? label,
      onClick: () => {
        if (!disabled) choose();
      },
      onKeyDown: (event: React.KeyboardEvent<SVGGElement>) => {
        if (!disabled && (event.key === "Enter" || event.key === " ")) {
          event.preventDefault();
          choose();
        }
      },
      onPointerDown: (event: React.PointerEvent<SVGGElement>) => {
        if (!disabled) event.stopPropagation();
      },
    };
  }
  return (
    <svg
      ref={surface}
      style={pointer.style}
      onPointerDown={(event) => pointer.onPointerDown(pointerEvent(event))}
      onPointerMove={(event) => pointer.onPointerMove(pointerEvent(event))}
      onPointerUp={(event) => pointer.onPointerUp(pointerEvent(event))}
      onPointerCancel={pointer.onPointerCancel}
      onLostPointerCapture={pointer.onLostPointerCapture}
      className={`db-grid ${className}`}
      role="group"
      aria-label={label}
      viewBox={`${box.x - 15} ${box.y - 15} ${box.width + 30} ${box.height + 30}`}
    >
      <g
        transform={`translate(${transform.x} ${transform.y}) scale(${transform.scale})`}
      >
        {(renderTile || tileProps) &&
          layout.getTiles().map((tile) => (
            <g key={tile.ref} data-tile-ref={tile.ref} pointerEvents="none">
              {tileProps && (
                <path
                  d={tile.outlines
                    .map(
                      (loop) =>
                        loop
                          .map(
                            (point, index) =>
                              `${index === 0 ? "M" : "L"}${point.x},${point.y}`,
                          )
                          .join(" ") + " Z",
                    )
                    .join(" ")}
                  fillRule="evenodd"
                  {...tileProps(tile)}
                />
              )}
              {renderTile?.(tile)}
            </g>
          ))}
        {layout.getSpaces().map((space, index) => (
          <DropControl
            key={space.id}
            dropTarget={dropTarget("space", space.id)}
            {...control(
              "space",
              space,
              "name" in space.data && typeof space.data.name === "string"
                ? space.data.name
                : text.space(index + 1),
            )}
          >
            <polygon
              className="db-grid-cell"
              points={space
                .points()
                .map((point) => `${point.x},${point.y}`)
                .join(" ")}
              {...spaceProps?.(space)}
            />
            {renderSpace?.(space)}
          </DropControl>
        ))}
        {layout.getEdges().map((edge, index) => (
          <DropControl
            key={edge.id}
            dropTarget={dropTarget("edge", edge.id)}
            {...control("edge", edge, text.edge(index + 1))}
            data-target-kind="edge"
          >
            {edge.getIsSelectable() && (
              <EdgeHitArea edge={edge} size={hitSize(edge)} />
            )}
            <line
              x1={edge.line[0].x}
              y1={edge.line[0].y}
              x2={edge.line[1].x}
              y2={edge.line[1].y}
              stroke="var(--muted-foreground)"
              strokeWidth={8}
              {...edgeProps?.(edge)}
            />
            {renderEdge?.(edge)}
          </DropControl>
        ))}
        {layout.getVertices().map((vertex, index) => (
          <DropControl
            key={vertex.id}
            dropTarget={dropTarget("vertex", vertex.id)}
            {...control("vertex", vertex, text.vertex(index + 1))}
            data-target-kind="vertex"
          >
            {vertex.getIsSelectable() && (
              <circle
                data-hit-area="vertex"
                cx={vertex.center.x}
                cy={vertex.center.y}
                r={hitSize(vertex) / 2}
                fill="transparent"
              />
            )}
            <circle
              cx={vertex.center.x}
              cy={vertex.center.y}
              r={9}
              fill="var(--muted)"
              {...vertexProps?.(vertex)}
            />
            {renderVertex?.(vertex)}
          </DropControl>
        ))}
      </g>
    </svg>
  );
}

function EdgeHitArea({ edge, size }: { edge: Edge; size: number }) {
  const [start, end] = edge.line;
  const dx = end.x - start.x;
  const dy = end.y - start.y;
  // A filled capsule retains real bounds even for horizontal or vertical edges.
  return (
    <rect
      data-hit-area="edge"
      x={-size / 2}
      y={-size / 2}
      width={Math.hypot(dx, dy) + size}
      height={size}
      rx={size / 2}
      transform={`translate(${start.x} ${start.y}) rotate(${(Math.atan2(dy, dx) * 180) / Math.PI})`}
      fill="transparent"
    />
  );
}

/** The browser hit-tests the rendered shapes under every transform. */
function DropControl({
  dropTarget,
  children,
  style,
  ...props
}: ComponentProps<"g"> & { dropTarget: DropTarget | null }) {
  const drop = useDropArea(dropTarget);
  return (
    <g
      {...props}
      {...drop.props}
      // A destination stays hittable while a card is dragged over it.
      style={dropTarget ? { ...style, pointerEvents: "auto" } : style}
    >
      {children}
    </g>
  );
}

function matchesTarget(
  target: RuntimeBoardTarget,
  kind: "space" | "edge" | "vertex",
  boardId: string,
  id: string,
) {
  return (
    target.kind === kind &&
    (target.valueKind === "board-space"
      ? target.value.boardId === boardId && target.value.spaceId === id
      : target.boardId === boardId && target.value === id)
  );
}
