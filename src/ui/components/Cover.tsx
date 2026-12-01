import { useState } from 'react';
import { IconAlbum, IconArtist } from './Icons';

type CoverProps = {
  src?: string;
  alt?: string;
  round?: boolean;
  className?: string;
  eager?: boolean;
};

/** La clé force la remise à zéro quand l'image change. */
export function Cover(props: CoverProps) {
  return <CoverInner key={props.src ?? 'none'} {...props} />;
}

function CoverInner({ src, alt = '', round, className = '', eager }: CoverProps) {
  const [failed, setFailed] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const cls = `cover ${round ? 'cover--round' : ''} ${className}`;
  if (!src || failed) {
    return <div className={`${cls} cover--empty`}>{round ? <IconArtist size={36} /> : <IconAlbum size={36} />}</div>;
  }
  return (
    <div className={cls}>
      <img
        src={src}
        alt={alt}
        loading={eager ? 'eager' : 'lazy'}
        decoding="async"
        draggable={false}
        className={loaded ? 'is-loaded' : ''}
        onLoad={() => setLoaded(true)}
        onError={() => setFailed(true)}
      />
    </div>
  );
}
