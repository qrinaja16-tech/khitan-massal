export function AdvertaLogoMark({
  className = "w-5 h-5",
}: {
  className?: string;
}) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 128 128"
      fill="none"
      className={className}
      aria-hidden="true"
    >
      <path d="M70 22V66L50 106H28L70 22Z" fill="currentColor" />
      <rect x="78" y="22" width="22" height="84" fill="currentColor" />
    </svg>
  );
}
