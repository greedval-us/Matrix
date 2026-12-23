import tailwind from 'tailwindcss';
import autoprefixer from 'autoprefixer';
import theme from './tailwind.config.ts';

export default { plugins: [tailwind(theme), autoprefixer()] };
