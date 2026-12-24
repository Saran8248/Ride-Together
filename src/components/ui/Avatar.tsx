import React from "react";
import { getInitials } from "@/lib/validation";

interface AvatarProps {
  name: string;
  color: string;
  size?: "sm" | "md" | "lg";
  ringClass?: string;
}

const sizeMap = {
  sm: "h-8 w-8 text-xs",
  md: "h-10 w-10 text-sm",
  lg: "h-12 w-12 text-base",
};

export function Avatar({ name, color, size = "md", ringClass = "" }: AvatarProps) {
  return (
    <div
      className={`inline-flex shrink-0 items-center justify-center rounded-full font-bold text-white shadow-sm select-none ${sizeMap[size]} ${ringClass}`}
      style={{ backgroundColor: color }}
      aria-hidden="true"
    >
      {getInitials(name)}
    </div>
  );
}
