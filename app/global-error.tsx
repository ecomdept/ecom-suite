"use client";

export default function GlobalError({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <html lang="en">
      <body style={{ fontFamily: "system-ui, sans-serif", display: "grid", minHeight: "100svh", placeItems: "center", margin: 0, background: "#f6f3ee", color: "#171717" }}>
        <div style={{ textAlign: "center", padding: 24 }}>
          <h1 style={{ fontSize: 24, margin: 0 }}>Something went wrong</h1>
          <p style={{ fontSize: 14, color: "#475569" }}>The workroom could not load. Please try again.</p>
          <button onClick={reset} style={{ marginTop: 12, padding: "10px 16px", borderRadius: 10, border: 0, background: "#171717", color: "#fff", fontWeight: 600, cursor: "pointer" }} type="button">Try again</button>
        </div>
      </body>
    </html>
  );
}
