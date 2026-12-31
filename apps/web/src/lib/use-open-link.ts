// A link that opens one item on a page (/contacts?open=<id>, /insurance?policy=<id>).
// The link is used up as it opens, so the same link followed again while the
// page is still up opens the item again. Phone twin: apps/mobile/src/lib/use-open-link.ts.
import { useEffect, useRef } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";

export function useOpenLink(param: "open" | "tab" | "policy" | "focus" | "comment", open: (id: string) => void, ready?: (id: string) => boolean): void {
  const params = useSearchParams();
  const pathname = usePathname();
  const router = useRouter();
  const id = params.get(param);
  const found = !!id && (ready?.(id) ?? true);
  const useUp = useRef<(id: string) => void>(() => {});
  useEffect(() => {
    useUp.current = (linked) => {
      open(linked);
      const rest = new URLSearchParams(params);
      rest.delete(param);
      router.replace(rest.size ? `${pathname}?${rest}` : pathname, { scroll: false });
    };
  });
  useEffect(() => {
    if (id && found) useUp.current(id);
  }, [id, found]);
}
