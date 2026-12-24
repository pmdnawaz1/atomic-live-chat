import QRCode from "qrcode";

interface QrCodeProps {
  value: string;
  size?: number;
  className?: string;
  ariaLabel?: string;
}

/**
 * High-precision vector SVG QR code generator.
 * Converts the QR matrix directly into an optimized SVG path
 * with zero external network requests and pixel-crisp rendering.
 */
export function QrCode({
  value,
  size = 180,
  className = "",
  ariaLabel = "QR Code to download Android app on Google Play",
}: QrCodeProps) {
  let modules;
  try {
    modules = QRCode.create(value, { errorCorrectionLevel: "M" }).modules;
  } catch {
    return <span>QR unavailable</span>;
  }

  const matrixSize = modules.size;
  const margin = 4; // quiet zone
  const totalSize = matrixSize + margin * 2;

  const pathParts: string[] = [];
  for (let row = 0; row < matrixSize; row++) {
    for (let col = 0; col < matrixSize; col++) {
      if (modules.get(row, col)) {
        const x = col + margin;
        const y = row + margin;
        pathParts.push(`M${x},${y}h1v1h-1z`);
      }
    }
  }
  const path = pathParts.join("");

  return (
    <svg
      role="img"
      aria-label={ariaLabel}
      viewBox={`0 0 ${totalSize} ${totalSize}`}
      width={size}
      height={size}
      className={`select-none ${className}`}
      shapeRendering="crispEdges"
    >
      <rect width={totalSize} height={totalSize} fill="#FFFFFF" rx="1.5" />
      <path d={path} fill="#0F172A" />
    </svg>
  );
}
