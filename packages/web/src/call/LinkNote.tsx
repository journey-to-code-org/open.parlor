// A connection that isn't up yet, said where the other person's picture would be: how long it has
// been trying, and if it's stuck, Try again and Why?. Nothing once it's connected.
import { useEffect, useState } from "react";
import { linkWords, type Link } from "./link";
import "./link.css";

export function LinkNote({ link, name, device, relay, onRetry, className = "" }: { link: Link; name: string; device?: string; relay: boolean; onRetry: () => void; className?: string }) {
  const [details, setDetails] = useState(false);
  // Ticks while connecting, so "connecting" can turn into "can't connect".
  const [, tick] = useState(0);
  const waiting = link.state !== "connected";
  useEffect(() => {
    if (!waiting) return;
    const timer = setInterval(() => tick((n) => n + 1), 1000);
    return () => clearInterval(timer);
  }, [waiting]);
  const words = linkWords(link, name, relay, Date.now(), device);
  if (!words) return null;
  return (
    <div className={`call-link${words.stuck ? " call-stuck" : ""} ${className}`} role="status">
      <strong>{words.title}</strong>
      {words.stuck && (
        <span className="call-link-buttons">
          <button type="button" onClick={onRetry}>
            Try again
          </button>
          <button type="button" className="secondary" aria-expanded={details} onClick={() => setDetails(!details)}>
            Why?
          </button>
        </span>
      )}
      {details && (
        <span className="call-link-details">
          {words.why} {words.details}
        </span>
      )}
    </div>
  );
}
