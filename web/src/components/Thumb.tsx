import { api } from "../api/client";
import { fmtDay } from "../domain/dates";
import type { Photo } from "../domain/types";

interface Props {
  photo: Photo | null | undefined;
  size?: 240 | 480 | 720;
  className?: string;
  eager?: boolean;
}

export function Thumb({ photo, size = 240, className = "", eager = false }: Props) {
  if (!photo) return <span className={`thumb thumb-empty ${className}`} aria-hidden="true" />;
  return (
    <img
      className={`thumb ${className}`}
      src={api.thumb(photo.id, size)}
      alt={`Bild från ${fmtDay(photo.date)}`}
      loading={eager ? "eager" : "lazy"}
      decoding="async"
      draggable={false}
    />
  );
}
