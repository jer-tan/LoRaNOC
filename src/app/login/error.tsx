"use client";

export default function LoginError({ reset }: { error: Error; reset: () => void }) {
  return <main className="error-page"><div><div className="empty-title">Authentication is temporarily unavailable</div><p className="empty-copy">Check the database connection and try again.</p><button className="button" type="button" onClick={reset}>Try again</button></div></main>;
}
