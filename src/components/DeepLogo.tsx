interface DeepLogoProps {
  size?: number;
  className?: string;
}

/**
 * Playful square 3-D architectural emblem in Aubergine, Tangerine, Electric Mint, and Cream.
 */
export function DeepLogo({ size = 32, className = '' }: DeepLogoProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 40 40"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
      className={className}
    >
      <rect x="1" y="1" width="38" height="38" rx="11" fill="#1B1136" />

      <path
        d="M10.5 9.5H18.5C24.5751 9.5 29.5 14.201 29.5 20C29.5 25.799 24.5751 30.5 18.5 30.5H10.5V9.5Z"
        stroke="#FF5C35"
        strokeWidth="2.4"
        strokeLinejoin="round"
      />

      <path
        d="M10.5 13.4H17.3C21.2764 13.4 24.5 16.3549 24.5 20C24.5 23.6451 21.2764 26.6 17.3 26.6H10.5V13.4Z"
        stroke="#00D4AA"
        strokeWidth="2.1"
        strokeLinejoin="round"
      />

      <path
        d="M10.5 16.8H15.8C17.8987 16.8 19.6 18.2327 19.6 20C19.6 21.7673 17.8987 23.2 15.8 23.2H10.5V16.8Z"
        fill="#D4F842"
      />
    </svg>
  );
}
