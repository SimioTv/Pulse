import { useRef, useState } from 'react';
import { offlineImage } from '../../state/offlineExtras';
import { IconAlbum, IconArtist } from './Icons';

type CoverProps = {
  src?: string;
  alt?: string;
  round?: boolean;
  className?: string;
  eager?: boolean;
};

/**
 * La clé force la remise à zéro quand l'image change. L'image précédente reste dessous pendant que la
 * nouvelle apparaît : deux pochettes identiques (titres d'un même album) s'enchaînent sans aucun effet.
 */
export function Cover(props: CoverProps) {
  const shown = useRef<string | undefined>(undefined);
  const under = shown.current !== props.src ? shown.current : undefined;
  return (
    <CoverInner
      key={props.src ?? 'none'}
      {...props}
      under={under}
      onShown={() => {
        shown.current = props.src;
      }}
    />
  );
}

function CoverInner({
  src,
  alt = '',
  round,
  className = '',
  eager,
  under,
  onShown,
}: CoverProps & { under?: string; onShown: () => void }) {
  const [failed, setFailed] = useState(false);
  const [local, setLocal] = useState<string | null>(null);
  const [loaded, setLoaded] = useState(false);
  const cls = `cover ${round ? 'cover--round' : ''} ${className}`;
  if (!src || failed) {
    return <div className={`${cls} cover--empty`}>{round ? <IconArtist size={36} /> : <IconAlbum size={36} />}</div>;
  }
  return (
    <div className={cls}>
      {under && !loaded && <img src={under} alt="" draggable={false} className="is-loaded cover__under" />}
      <img
        src={local ?? src}
        alt={alt}
        loading={eager ? 'eager' : 'lazy'}
        decoding="async"
        draggable={false}
        className={loaded ? 'is-loaded' : ''}
        onLoad={() => {
          setLoaded(true);
          onShown();
        }}
        onError={() => {
          // Hors ligne : la pochette gardée avec les téléchargements, s'il y en a une.
          if (local || !src) return setFailed(true);
          void offlineImage(src).then((u) => (u ? setLocal(u) : setFailed(true)));
        }}
      />
    </div>
  );
}
