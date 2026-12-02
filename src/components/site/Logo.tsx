import Link from "next/link";

import { BRAND_NAME } from "@/lib/storefront.config";

export default function Logo() {
  const [first, second] = BRAND_NAME.split(" // ");

  return (
    <Link
      href="/"
      aria-label={`${BRAND_NAME} home`}
      className="whitespace-nowrap text-[15px] font-extrabold tracking-tight text-heading"
    >
      {first}
      {second && (
        <>
          <span className="mx-1.5 font-mono font-normal text-muted">{"//"}</span>
          {second}
        </>
      )}
    </Link>
  );
}
