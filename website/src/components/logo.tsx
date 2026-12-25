import Image from "next/image";

export function LogoMark({ size = 32 }: { size?: number }) {
  return (
    <Image
      src="/icon.svg"
      alt=""
      width={size}
      height={size}
      unoptimized
      className="shrink-0"
    />
  );
}
