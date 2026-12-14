/** @type {import('tailwindcss').Config} */
// Colors are theme tokens (src/styles/themes.css); never add hex values here.
const t = (name) => `rgb(var(--${name}) / <alpha-value>)`;

export default {
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  theme: {
    extend: {
      colors: {
        void: t('bg-void'),
        ground: t('bg-base'),
        surface: { 1: t('surface-1'), 2: t('surface-2'), 3: t('surface-3') },
        line: t('border-subtle'),
        glow: t('border-glow'),
        accent: { blue: t('accent-blue'), cyan: t('accent-cyan'), indigo: t('accent-indigo'), ice: t('accent-ice') },
        fg: { DEFAULT: t('text-primary'), muted: t('text-muted'), faint: t('text-faint') },
        online: t('status-online'),
        danger: t('status-danger'),
        warn: t('status-warn'),
        'on-accent': t('on-accent'),
        // Legacy names, remapped to tokens so existing shark-* classes follow the theme.
        shark: {
          bg: t('bg-void'),
          panel: t('bg-base'),
          card: t('surface-1'),
          elevated: t('surface-2'),
          'elevated-hover': t('surface-3'),
          gold: t('status-warn'),
          purple: t('accent-blue'),
          'purple-dim': t('accent-indigo'),
          blue: t('accent-cyan'),
          text: t('text-primary'),
          muted: t('text-muted'),
          green: t('status-online'),
          red: t('status-danger'),
        }
      },
      backgroundImage: {
        'accent-grad': 'linear-gradient(135deg, rgb(var(--accent-blue)), rgb(var(--accent-cyan)))',
      },
    },
  },
  plugins: [],
}
