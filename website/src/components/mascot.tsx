export function Mascot({
  className,
  color = "#48aaff",
  size = 28,
}: {
  className?: string;
  color?: string;
  size?: number | string;
}) {
  return (
    <svg
      className={`mascot-bob ${className ?? ""}`}
      width={size}
      height={size}
      viewBox="0 0 100 100"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      role="img"
      aria-label="Assistant"
    >
      <ellipse cx="50" cy="56" rx="24" ry="18" fill={color} />
      <g className="mascot-blink" transform-box="fill-box" transform-origin="center">
        <ellipse cx="37" cy="51" rx="5" ry="3" fill="white" />
        <ellipse cx="37" cy="51" rx="2.5" ry="2" fill="#0d0d0d" />
        <ellipse cx="63" cy="51" rx="5" ry="3" fill="white" />
        <ellipse cx="63" cy="51" rx="2.5" ry="2" fill="#0d0d0d" />
      </g>
      <path d="M42 66 Q50 72 58 66" stroke={color} strokeWidth="2" strokeLinecap="round" />
    </svg>
  );
}
