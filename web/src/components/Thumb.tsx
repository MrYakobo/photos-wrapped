import { useEffect, useRef, useState } from "react";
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

/**
 * En bild, eller en video som spelas ljudlöst i loop när den syns.
 * Videon hämtas först när den kommer i bild, eftersom den kan behöva laddas ner från iCloud.
 */
export function Media({ photo, size = 240, className = "", eager = false }: Props) {
  const ref = useRef<HTMLVideoElement>(null);
  const [src, setSrc] = useState<string>();
  useEffect(() => {
    const el = ref.current;
    if (!el || !photo?.video) return;
    const io = new IntersectionObserver(([e]) => {
      if (e.isIntersecting) {
        setSrc(api.video(photo.id));
        el.play().catch(() => undefined);
      } else el.pause();
    }, { threshold: 0.5 });
    io.observe(el);
    return () => io.disconnect();
  }, [photo?.id, photo?.video]);

  if (!photo?.video) return <Thumb photo={photo} size={size} className={className} eager={eager} />;
  return (
    <video ref={ref} className={`thumb ${className}`} poster={api.thumb(photo.id, size)} src={src}
      muted loop playsInline autoPlay preload="none" aria-label={`Video från ${fmtDay(photo.date)}`} />
  );
}
