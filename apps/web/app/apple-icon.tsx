import { ImageResponse } from "next/og";

export const size = {
  width: 180,
  height: 180,
};

export const contentType = "image/png";

export default function AppleIcon() {
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          backgroundColor: "#0a0b0e",
        }}
      >
        <svg
          width="136"
          height="136"
          viewBox="0 0 24 24"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
        >
          <rect
            x="1"
            y="1"
            width="22"
            height="22"
            rx="5.5"
            fill="#12141a"
            stroke="#1c1f27"
            strokeWidth="1"
          />
          <path
            d="M17.25 6.75H9.5C7.15 6.75 5.5 8.15 5.5 10.1C5.5 11.78 6.82 12.82 9.1 13.18L14.9 14.1"
            stroke="#f2f2ee"
            strokeWidth="2.3"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <path
            d="M8.75 11.65L15.25 13.6"
            stroke="#22c58b"
            strokeWidth="2.5"
            strokeLinecap="round"
          />
          <path
            d="M14.9 14.1C17.18 14.48 18.5 15.52 18.5 17.2C18.5 19.15 16.85 20.5 14.5 20.5H8.25"
            stroke="#f2f2ee"
            strokeWidth="2.3"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <circle cx="6.4" cy="19.8" r="1.6" fill="#22c58b" />
        </svg>
      </div>
    ),
    {
      ...size,
    }
  );
}
