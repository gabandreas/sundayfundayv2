import React from "react";
import { BrandKineticLoader } from "./BrandKineticLoader";

export function WorkspaceSkeleton({
  rows: _rows = 3,
  cards: _cards = 4,
}: {
  rows?: number;
  cards?: number;
}) {
  return (
    <div
      data-testid="workspace-pane-loader"
      className="min-h-[62vh] w-full flex items-center justify-center"
    >
      <BrandKineticLoader variant="pane" />
    </div>
  );
}
