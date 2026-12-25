interface BrandLogoProps {
  size?: number;
  className?: string;
}

/**
 * Approved Concept C ("玉白红笺·iOS玻璃财税历") transparent Retina brand icon:
 * coral-red iOS calendar header + frosted calendar grid (tax red + FX amber highlights)
 * + tilted translucent sapphire-blue glass ¥ emblem.
 */
export function BrandLogo({ size = 36, className = '' }: BrandLogoProps) {
  return (
    <img
      src="/brand-icon-128.png?v=c1"
      srcSet="/brand-icon-128.png?v=c1 1x, /brand-icon-512.png?v=c1 2x"
      alt="财历 FinCal"
      width={size}
      height={size}
      style={{ width: size, height: size }}
      className={`shrink-0 object-contain select-none drop-shadow-[0_1px_2px_rgba(0,0,0,0.10)] ${className}`}
      draggable={false}
    />
  );
}
