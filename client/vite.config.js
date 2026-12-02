import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// Use React's automatic JSX runtime so components do not need
// to import React in every file that contains JSX.
export default defineConfig({
  plugins: [react({ jsxRuntime: 'automatic' })],
});
