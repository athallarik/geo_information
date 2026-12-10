import {defineConfig} from 'vite';

// /api diteruskan ke server PostGIS (npm run api) saat VITE_API_URL=/api
export default defineConfig({
  server: {
    proxy: {'/api': 'http://localhost:3000'},
  },
  preview: {
    proxy: {'/api': 'http://localhost:3000'},
  },
});
