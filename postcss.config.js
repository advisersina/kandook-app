import tailwindcss from 'tailwindcss';
import autoprefixer from 'autoprefixer';

/**
 * Scale real px font sizes and line heights with the --font-scale variable.
 * This changes layout sizes for real (no visual zoom), so fixed overlays and
 * modal portals stay intact and scale with the rest of the app.
 */
const fontScale = {
  postcssPlugin: 'font-scale',
  Declaration(decl) {
    if (
      (decl.prop === 'font-size' || decl.prop === 'line-height') &&
      /^\d+(?:\.\d+)?px$/.test(decl.value)
    ) {
      decl.value = `calc(${decl.value} * var(--font-scale, 1))`;
    }
  },
};

export default {
  plugins: [fontScale, tailwindcss(), autoprefixer()],
};
