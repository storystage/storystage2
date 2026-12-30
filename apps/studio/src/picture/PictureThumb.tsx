import type { FilmPicture } from '@storystage/production';
import { useEffect, useState } from 'react';
import './picture.css';

/** A picture of the film's, small, with what the learner says is in it for a screen reader. */
export function PictureThumb({
  picture,
  bytes,
}: {
  readonly picture: FilmPicture;
  /** `null` when the film hasn't got its file: its place is kept, empty. */
  readonly bytes: Uint8Array | null;
}) {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    if (!bytes) return;
    const type = picture.file.endsWith('.png') ? 'image/png' : 'image/jpeg';
    const made = URL.createObjectURL(new Blob([bytes.slice()], { type }));
    // eslint-disable-next-line react-hooks/set-state-in-effect -- the address must be given back.
    setUrl(made);
    return () => URL.revokeObjectURL(made);
  }, [bytes, picture.file]);
  return <span className="bp-thumb">{url && bytes && <img src={url} alt={picture.label} />}</span>;
}
