import { Icon } from '@storystage/ui';

/** A model's picture on its card, or a plain box without one. Its name is beside it. */
export function BackstageThumb({ picture }: { readonly picture: string | null }) {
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
