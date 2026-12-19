import * as React from "react";
import type { Page } from "@layouthero/core";
import { centerCameraOn, fitBounds, panCameraByWorld } from "./camera.ts";
import { minimapModel } from "./minimap.ts";
import type { Camera, SceneBox } from "./types.ts";

const MINIMAP_WIDTH = 168;
const MINIMAP_HEIGHT = 112;

export interface MinimapProps {
  page: Page;
  sceneNodes: readonly SceneBox[] | null;
  camera: Camera;
  viewSize: { width: number; height: number };
  onCameraChange: (camera: Camera) => void;
}

/**
 * Simplified minimap of page roots with the current viewport rectangle.
 * Click centres the view at that world point; arrow keys pan in world units.
 * An empty page renders nothing.
 */
export const Minimap: React.FC<MinimapProps> = ({
  page,
  sceneNodes,
  camera,
  viewSize,
  onCameraChange,
}) => {
  const model = React.useMemo(
    () =>
      minimapModel({
        page,
        sceneNodes,
        camera,
        viewSize,
        width: MINIMAP_WIDTH,
        height: MINIMAP_HEIGHT,
      }),
    [page, sceneNodes, camera, viewSize],
  );

  if (!model) return null;

  const onPointerDown = (event: React.PointerEvent<HTMLDivElement>) => {
    event.stopPropagation();
    const rect = event.currentTarget.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    const mapX = ((event.clientX - rect.left) / rect.width) * model.width;
    const mapY = ((event.clientY - rect.top) / rect.height) * model.height;
    const world = model.mapToWorld(mapX, mapY);
    onCameraChange(centerCameraOn(viewSize, world.x, world.y, camera.zoom));
  };

  const onKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    if (event.nativeEvent.isComposing || event.keyCode === 229) return;
    const stepX = model.worldBounds.width * 0.1;
    const stepY = model.worldBounds.height * 0.1;
    if (event.key === "ArrowLeft") {
      event.preventDefault();
      event.stopPropagation();
      onCameraChange(panCameraByWorld(camera, -stepX, 0));
    } else if (event.key === "ArrowRight") {
      event.preventDefault();
      event.stopPropagation();
      onCameraChange(panCameraByWorld(camera, stepX, 0));
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      event.stopPropagation();
      onCameraChange(panCameraByWorld(camera, 0, -stepY));
    } else if (event.key === "ArrowDown") {
      event.preventDefault();
      event.stopPropagation();
      onCameraChange(panCameraByWorld(camera, 0, stepY));
    } else if (event.key === "Home") {
      event.preventDefault();
      event.stopPropagation();
      onCameraChange(fitBounds(viewSize, model.worldBounds, 24));
    }
  };

  return (
    <div
      className="lh-minimap"
      role="application"
      aria-label="Minimap navigation"
      aria-keyshortcuts="ArrowLeft ArrowRight ArrowUp ArrowDown Home"
      title="Minimap: click to centre the view. Arrow keys pan; Home fits the page."
      tabIndex={0}
      data-minimap-zoom={String(camera.zoom)}
      onPointerDown={onPointerDown}
      onKeyDown={onKeyDown}
    >
      {model.frameRects.map((frame) => (
        <div
          key={frame.id}
          className="lh-minimap-frame"
          data-minimap-frame={frame.id}
          title={frame.name}
          style={{
            left: frame.rect.x,
            top: frame.rect.y,
            width: Math.max(1, frame.rect.width),
            height: Math.max(1, frame.rect.height),
          }}
        />
      ))}
      <div
        className="lh-minimap-viewport"
        data-minimap-viewport={`${model.viewportRect.x},${model.viewportRect.y},${model.viewportRect.width},${model.viewportRect.height}`}
        style={{
          left: model.viewportRect.x,
          top: model.viewportRect.y,
          width: Math.max(1, model.viewportRect.width),
          height: Math.max(1, model.viewportRect.height),
        }}
      />
    </div>
  );
};
