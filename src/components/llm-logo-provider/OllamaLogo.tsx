type OllamaLogoProps = {
  className?: string;
};

/**
 * Ollama provider logo — a simple llama silhouette in the Ollama accent color.
 * Inline SVG so it needs no public asset and tree-shakes with the bundle.
 */
const OllamaLogo = ({ className = 'w-5 h-5' }: OllamaLogoProps) => (
  <svg
    viewBox="0 0 24 24"
    role="img"
    aria-label="Ollama"
    className={className}
    fill="none"
    xmlns="http://www.w3.org/2000/svg"
  >
    <g stroke="#FF6B35" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
      {/* ears */}
      <path d="M7.5 6.5C6.6 5 6.4 3.4 6.9 2.6c.7-.4 1.7.6 2.1 1.9" />
      <path d="M16.5 6.5c.9-1.5 1.1-3.1.6-3.9-.7-.4-1.7.6-2.1 1.9" />
      {/* head + neck + body */}
      <path d="M8.4 5.2C7.6 6.3 7.2 7.7 7.2 9v2.2c0 1-.5 1.6-1.1 2.4-.7.9-1.1 2-1.1 3.2V21" />
      <path d="M15.6 5.2c.8 1.1 1.2 2.5 1.2 3.8V18c0 1 .4 2 .4 3" />
      <path d="M7.2 11.2c1.4.9 3 1.3 4.8 1.3s3.4-.4 4.8-1.3" />
      <path d="M9 21v-3.5M13 21v-3.5" />
    </g>
    <circle cx="9.4" cy="8.6" r="0.8" fill="#FF6B35" />
    <circle cx="14.6" cy="8.6" r="0.8" fill="#FF6B35" />
  </svg>
);

export default OllamaLogo;
