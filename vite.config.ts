import basicSsl from "@vitejs/plugin-basic-ssl";
import { defineConfig } from "vite";

export default defineConfig(({ mode }) => ({
    // Phones give the position and the sensors only over https
    plugins: [basicSsl()],
    build: {
        outDir: "dist",
        emptyOutDir: true,
        target: "es2022",
        // Keeps the sources out of the published site
        sourcemap: mode !== "production",
        minify: "terser",
        terserOptions: {
            compress: true,
            mangle: true,
            format: {
                comments: false
            }
        },
        // openglobus is a single large bundle, the default 500 kB warning is noise here
        chunkSizeWarningLimit: 2000
    },
    server: {
        // Opens the server to other devices in the local network
        host: true,
        port: 3000,
        open: true
    },
    preview: {
        port: 3000
    }
}));
