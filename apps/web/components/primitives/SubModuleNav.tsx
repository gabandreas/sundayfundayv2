"use client";

import React from "react";

export interface SubModuleNavItem<T extends string> {
  key: T;
  label: string;
}

export function SubModuleNav<T extends string>({
  items,
  activeKey,
  onSelect,
}: {
  items: ReadonlyArray<SubModuleNavItem<T>>;
  activeKey: T;
  onSelect: (key: T) => void;
}) {
  return (
    <div className="flex items-center gap-6 border-b border-border-subtle overflow-x-auto no-scrollbar whitespace-nowrap">
      {items.map((item) => {
        const isActive = item.key === activeKey;
        return (
          <button
            key={item.key}
            type="button"
            aria-current={isActive ? "page" : undefined}
            onClick={() => onSelect(item.key)}
            className={`relative pb-3 text-xs font-medium font-sans border-b-2 -mb-px transition-[color,border-color,transform] duration-150 ease-out active:scale-[0.98] shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/45 ${
              isActive
                ? "text-text-primary border-accent"
                : "text-text-tertiary border-transparent hover:text-text-primary"
            }`}
          >
            {item.label}
          </button>
        );
      })}
    </div>
  );
}
