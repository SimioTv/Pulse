import markLight from '../assets/pulse-mark.svg';
import markDark from '../assets/pulse-mark-dark.svg';
import wordLight from '../assets/pulse-wordmark.svg';
import wordDark from '../assets/pulse-wordmark-dark.svg';

/**
 * Logo Pulse en vectoriel. Deux variantes du ruban : la fin Prune est éclaircie sur fond sombre.
 * Les deux images sont présentes ; le thème (data-scheme) affiche la bonne, sans attendre React.
 */
export function BrandMark({ className = '', alt = '' }: { className?: string; alt?: string }) {
  return (
    <>
      <img src={markDark} alt={alt} className={`brand brand--on-dark ${className}`} />
      <img src={markLight} alt={alt} className={`brand brand--on-light ${className}`} />
    </>
  );
}

export function BrandWordmark({ className = '' }: { className?: string }) {
  return (
    <>
      <img src={wordDark} alt="Pulse" className={`brand brand--on-dark ${className}`} />
      <img src={wordLight} alt="Pulse" className={`brand brand--on-light ${className}`} />
    </>
  );
}
