"use client";

import React from "react";
import { inferHttpStatusFromError } from "@/components/primitives/HttpErrorState";

export default function GlobalErrorPage({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  const statusCode = inferHttpStatusFromError(error);

  return (
    <html lang="en">
      <body
        style={{
          margin: 0,
          backgroundColor: "#0a0b0e",
          color: "#f2f2ee",
          fontFamily: "system-ui, -apple-system, sans-serif",
          minHeight: "100vh",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          padding: "24px",
        }}
      >
        <div
          style={{
            width: "100%",
            maxWidth: "480px",
            backgroundColor: "#12141a",
            border: "1px solid #1c1f27",
            borderRadius: "12px",
            padding: "28px",
          }}
        >
          <div
            style={{
              display: "flex",
              alignItems: "baseline",
              justifyContent: "space-between",
              borderBottom: "1px solid #1c1f27",
              paddingBottom: "16px",
              marginBottom: "16px",
            }}
          >
            <div style={{ display: "flex", alignItems: "baseline", gap: "12px" }}>
              <span
                style={{
                  fontFamily: "'Plus Jakarta Sans', system-ui, sans-serif",
                  fontSize: "44px",
                  fontWeight: 600,
                  lineHeight: 1,
                }}
              >
                {statusCode}
              </span>
              <span
                style={{
                  fontFamily: "system-ui, -apple-system, sans-serif",
                  fontSize: "12px",
                  fontWeight: 500,
                  color: "#e06c53",
                }}
              >
                Application boundary fault
              </span>
            </div>
            <span
              style={{
                fontFamily: "system-ui, -apple-system, sans-serif",
                fontSize: "11px",
                color: "#7a808d",
              }}
            >
              Sunday Funday ERP
            </span>
          </div>

          <h1 style={{ fontSize: "16px", fontWeight: 600, margin: "0 0 8px 0" }}>
            Root application fault
          </h1>
          <p
            style={{
              fontSize: "13px",
              color: "#a1a6b3",
              lineHeight: 1.5,
              margin: "0 0 20px 0",
            }}
          >
            A root layout or transport exception occurred. Reload the route to
            re-establish the session.
          </p>

          {error?.digest && (
            <div
              style={{
                fontFamily: "monospace",
                fontSize: "11px",
                color: "#a1a6b3",
                backgroundColor: "#0d0f13",
                border: "1px solid #1c1f27",
                borderRadius: "6px",
                padding: "8px 12px",
                marginBottom: "18px",
              }}
            >
              Trace Digest: {error.digest}
            </div>
          )}

          <div style={{ display: "flex", gap: "10px" }}>
            <button
              type="button"
              onClick={() => reset()}
              style={{
                backgroundColor: "#f2f2ee",
                color: "#0a0b0e",
                border: "1px solid #f2f2ee",
                borderRadius: "8px",
                padding: "8px 14px",
                fontSize: "12px",
                fontWeight: 600,
                cursor: "pointer",
              }}
            >
              Reload Application
            </button>
            <a
              href="/"
              style={{
                backgroundColor: "#171a21",
                color: "#a1a6b3",
                border: "1px solid #262a36",
                borderRadius: "8px",
                padding: "8px 14px",
                fontSize: "12px",
                fontWeight: 500,
                textDecoration: "none",
              }}
            >
              Return to Overview
            </a>
          </div>
        </div>
      </body>
    </html>
  );
}
