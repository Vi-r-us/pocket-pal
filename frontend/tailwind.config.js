/** @type {import('tailwindcss').Config} */
export default {
  darkMode: 'class',
  content: ['./index.html', './src/**/*.{ts,tsx,js,jsx}'],
  theme: {
    extend: {
      colors: {
        background: 'var(--background)',
        'background-alt': 'var(--background-alt)',
        foreground: 'var(--foreground)',
        surface: {
          DEFAULT: 'var(--surface)',
          alt: 'var(--surface-alt)',
          solid: 'var(--surface-solid)',
        },
        raised: 'var(--raised)',
        soft: 'var(--soft)',
        chip: 'var(--chip)',
        stroke: {
          DEFAULT: 'var(--stroke)',
          strong: 'var(--stroke-strong)',
        },
        'v3-accent': {
          DEFAULT: 'var(--v3-accent)',
          deep: 'var(--v3-accent-deep)',
          foreground: 'var(--v3-on-accent)',
        },
        card: {
          DEFAULT: 'var(--card)',
          foreground: 'var(--card-foreground)',
        },
        popover: {
          DEFAULT: 'var(--popover)',
          foreground: 'var(--popover-foreground)',
        },
        primary: {
          DEFAULT: 'var(--primary)',
          foreground: 'var(--primary-foreground)',
        },
        secondary: {
          DEFAULT: 'var(--secondary)',
          foreground: 'var(--secondary-foreground)',
        },
        muted: {
          DEFAULT: 'var(--muted)',
          foreground: 'var(--muted-foreground)',
        },
        accent: {
          DEFAULT: 'var(--accent)',
          foreground: 'var(--accent-foreground)',
        },
        destructive: 'var(--destructive)',
        border: 'var(--border)',
        input: 'var(--input)',
        ring: 'var(--ring)',
        sidebar: {
          DEFAULT: 'var(--sidebar)',
          foreground: 'var(--sidebar-foreground)',
          primary: 'var(--sidebar-primary)',
          'primary-foreground': 'var(--sidebar-primary-foreground)',
          accent: 'var(--sidebar-accent)',
          'accent-foreground': 'var(--sidebar-accent-foreground)',
          border: 'var(--sidebar-border)',
          ring: 'var(--sidebar-ring)',
        },
        glass: {
          DEFAULT: 'var(--glass-bg)',
          strong: 'var(--glass-bg-strong)',
          border: 'var(--glass-border)',
          highlight: 'var(--glass-highlight)',
        },
        liquid: {
          DEFAULT: 'var(--glass-bg)',
          strong: 'var(--glass-bg-strong)',
          rim: 'var(--lg-rim)',
          'rim-soft': 'var(--lg-rim-soft)',
          fallback: 'var(--lg-fallback)',
        },
        trend: {
          positive: 'var(--trend-positive)',
          negative: 'var(--trend-negative)',
        },
        type: {
          income: 'var(--type-income)',
          expense: 'var(--type-expense)',
          savings: 'var(--type-savings)',
        },
        status: {
          active: 'var(--status-active)',
          inactive: 'var(--status-inactive)',
        },
      },
      transitionDuration: {
        fast: 'var(--motion-fast)',
        standard: 'var(--motion-standard)',
        slow: 'var(--motion-slow)',
      },
      transitionTimingFunction: {
        enter: 'var(--ease-enter)',
        exit: 'var(--ease-exit)',
        standard: 'var(--ease-standard)',
      },
      borderRadius: {
        lg: 'var(--radius)',
        md: 'calc(var(--radius) - 4px)',
        sm: 'calc(var(--radius) - 8px)',
      },
      fontFamily: {
        sans: ['DM Sans', 'sans-serif'],
      },
      backdropBlur: {
        glass: 'var(--glass-blur)',
        liquid: 'var(--lg-blur)',
      },
      boxShadow: {
        glass: 'var(--glass-shadow)',
        liquid: 'var(--lg-shadow)',
      },
      backgroundImage: {
        'glass-gradient':
          'linear-gradient(135deg, var(--glass-highlight) 0%, var(--glass-bg) 100%)',
      },
    },
  },
  plugins: [],
}
