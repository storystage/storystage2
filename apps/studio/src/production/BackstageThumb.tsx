import type { BackstageItem } from '@storystage/backstage';
import { Icon } from '@storystage/ui';
import { useEffect, useState } from 'react';

/** Where a card's picture comes from. */
export interface Thumbnails {
  /** The picture's URL if it's there now, or `null`. */
  thumbnail(id: BackstageItem['id']): string | null;
  /**
   * Reads one that isn't there yet: a model the class imported, whose files are read only when
   * they're needed. `null` if there's none. The same function each time, or it's asked again.
   */
  readThumbnail?: ((id: BackstageItem['id']) => Promise<string | null>) | undefined;
}

/**
 * A model's picture on its card, or a plain box without one. Its name is beside it. Only the cards
 * on the screen are drawn, so only their pictures are read.
 */
export function BackstageThumb({
  id,
  thumbnail,
  readThumbnail,
}: Thumbnails & { readonly id: BackstageItem['id'] }) {
  const [read, setRead] = useState<{ readonly id: string; readonly url: string } | null>(null);
  const picture = thumbnail(id) ?? (read?.id === id ? read.url : null);
  useEffect(() => {
    if (picture !== null || !readThumbnail) return;
    let live = true;
    void readThumbnail(id).then((url) => {
      if (live && url !== null) setRead({ id, url });
    });
    return () => {
      live = false;
    };
  }, [id, picture, readThumbnail]);
  return (
    <span className="pr-backstage-thumb" aria-hidden="true">
      {picture ? (
        <img src={picture} alt="" loading="lazy" decoding="async" />
      ) : (
        <Icon name="view_in_ar" size={32} />
      )}
    </span>
  );
}
