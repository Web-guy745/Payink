"use client";
import { useEffect, useRef } from "react";
import type { AnalyticsRoute } from "../lib/analytics";
import { trackAnalytics } from "../lib/analytics-client";

export default function PageView({ route }: { route: AnalyticsRoute }) {
  const sent = useRef(false);
  useEffect(() => {
    if (sent.current) return;
    sent.current = true;
    trackAnalytics({ event: "page_view", route });
  }, [route]);
  return null;
}
