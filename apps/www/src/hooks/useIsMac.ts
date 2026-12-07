import { useEffect, useState } from "react";

/** 閲覧している端末が Mac かどうか（判定できるまでは Mac として扱う） */
export function useIsMac() {
  const [isMac, setIsMac] = useState(true);
  useEffect(() => {
    setIsMac(/mac|iphone|ipad/i.test(navigator.userAgent));
  }, []);
  return isMac;
}
