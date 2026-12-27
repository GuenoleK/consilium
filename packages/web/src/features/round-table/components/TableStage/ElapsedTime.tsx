import { useEffect, useState } from "react";
import { useTranslation } from "../../../../i18n";

/** Seconds, then minutes, since a moment. */
export function ElapsedTime({ since }: { since: number }) {
  const { locale } = useTranslation();
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);
  const seconds = Math.max(0, Math.round((now - since) / 1000));
  const minutes = seconds >= 60;
  return <>{new Intl.NumberFormat(locale, { style: "unit", unit: minutes ? "minute" : "second", unitDisplay: "short" }).format(minutes ? Math.floor(seconds / 60) : seconds)}</>;
}
